import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';

/**
 * Constellation background (BL00D.MONEY style): glowing dots joined
 * by hairlines, drifting slowly on a canvas. Lines and dots near the
 * cursor brighten and link to it. Colours come from the active
 * palette's CSS variables and follow palette switches live.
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
    const mouse = { x: -9999, y: -9999 };

    interface Node {
      x: number;
      y: number;
      vx: number;
      vy: number;
      r: number;
      hub: boolean;
    }
    let nodes: Node[] = [];
    interface Pulse { a: Node; b: Node; t: number; speed: number }
    interface Ring { x: number; y: number; r: number; alpha: number }
    let pulses: Pulse[] = [];
    let rings: Ring[] = [];
    let frame = 0;
    const parallax = { x: 0, y: 0 };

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
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(
        Math.min(110, Math.max(42, (width * height) / 16000))
      );
      nodes = Array.from({ length: count }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.22,
        vy: (Math.random() - 0.5) * 0.22,
        r: i % 14 === 0 ? 2.6 : 1 + Math.random() * 1.3,
        hub: i % 14 === 0,
      }));
      if (prefersReduced) draw();
    };

    const LINK = 150;
    const CURSOR_LINK = 190;

    const draw = () => {
      frame += 1;
      ctx.clearRect(0, 0, width, height);
      // Slow parallax: the whole web leans a few px toward the cursor.
      const targetX = mouse.x > -100 ? (mouse.x / Math.max(width, 1) - 0.5) * -18 : 0;
      const targetY = mouse.y > -100 ? (mouse.y / Math.max(height, 1) - 0.5) * -12 : 0;
      parallax.x += (targetX - parallax.x) * 0.03;
      parallax.y += (targetY - parallax.y) * 0.03;
      ctx.save();
      ctx.translate(parallax.x, parallax.y);

      for (const node of nodes) {
        node.x += node.vx;
        node.y += node.vy;
        if (node.x < -20) node.x = width + 20;
        if (node.x > width + 20) node.x = -20;
        if (node.y < -20) node.y = height + 20;
        if (node.y > height + 20) node.y = -20;
      }

      // Hairline links between near nodes.
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const distSq = dx * dx + dy * dy;
          if (distSq > LINK * LINK) continue;
          const t = 1 - Math.sqrt(distSq) / LINK;
          ctx.strokeStyle = hexToRgba(colors.soft, 0.05 + t * 0.16);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }

      // Cursor links — the web reaches for the pointer.
      for (const node of nodes) {
        const dx = node.x - mouse.x;
        const dy = node.y - mouse.y;
        const dist = Math.hypot(dx, dy);
        if (dist > CURSOR_LINK) continue;
        const t = 1 - dist / CURSOR_LINK;
        ctx.strokeStyle = hexToRgba(colors.accent, t * 0.55);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(node.x, node.y);
        ctx.lineTo(mouse.x, mouse.y);
        ctx.stroke();
      }

      // Data pulses travelling along random links.
      if (!prefersReduced && frame % 26 === 0 && pulses.length < 14 && nodes.length > 2) {
        const a = nodes[Math.floor(Math.random() * nodes.length)];
        let best: Node | null = null;
        let bestDist = LINK;
        for (const n of nodes) {
          if (n === a) continue;
          const d = Math.hypot(n.x - a.x, n.y - a.y);
          if (d < bestDist) { bestDist = d; best = n; }
        }
        if (best) pulses.push({ a, b: best, t: 0, speed: 0.008 + Math.random() * 0.012 });
      }
      pulses = pulses.filter((pulse) => pulse.t <= 1);
      for (const pulse of pulses) {
        pulse.t += pulse.speed;
        const x = pulse.a.x + (pulse.b.x - pulse.a.x) * pulse.t;
        const y = pulse.a.y + (pulse.b.y - pulse.a.y) * pulse.t;
        const fade = Math.sin(Math.min(pulse.t, 1) * Math.PI);
        ctx.fillStyle = hexToRgba(colors.ink, fade * 0.9);
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = hexToRgba(colors.accent, fade * 0.25);
        ctx.beginPath();
        ctx.arc(x, y, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Expanding sonar rings from hub nodes.
      if (!prefersReduced && frame % 150 === 0) {
        const hubs = nodes.filter((n) => n.hub);
        const hub = hubs[Math.floor(Math.random() * hubs.length)];
        if (hub) rings.push({ x: hub.x, y: hub.y, r: 6, alpha: 0.5 });
      }
      rings = rings.filter((ring) => ring.alpha > 0.01);
      for (const ring of rings) {
        ring.r += 0.9;
        ring.alpha *= 0.985;
        ctx.strokeStyle = hexToRgba(colors.accent, ring.alpha);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Glowing dots; hubs get a soft halo ring.
      nodes.forEach((node, nodeIndex) => {
        const nearCursor =
          Math.hypot(node.x - mouse.x, node.y - mouse.y) < CURSOR_LINK;
        const twinkle = prefersReduced
          ? 1
          : 0.75 + 0.25 * Math.sin(frame * 0.04 + nodeIndex * 1.7);
        if (node.hub) {
          ctx.fillStyle = hexToRgba(colors.accent, nearCursor ? 0.22 : 0.1);
          ctx.beginPath();
          ctx.arc(node.x, node.y, node.r * 4.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = hexToRgba(
          nearCursor ? colors.ink : colors.accent,
          nearCursor ? 0.95 : (node.hub ? 0.85 : 0.55) * twinkle
        );
        ctx.beginPath();
        ctx.arc(node.x, node.y, nearCursor ? node.r * 1.35 : node.r, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    };

    const loop = () => {
      if (!running) return;
      draw();
      raf = requestAnimationFrame(loop);
    };

    const onMouseMove = (e: MouseEvent) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    };
    const onMouseLeave = () => {
      mouse.x = -9999;
      mouse.y = -9999;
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
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    document.documentElement.addEventListener('mouseleave', onMouseLeave);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      running = false;
      cancelAnimationFrame(raf);
      paletteObserver.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMouseMove);
      document.documentElement.removeEventListener('mouseleave', onMouseLeave);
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
