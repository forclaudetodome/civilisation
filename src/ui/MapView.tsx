import { useEffect, useRef } from 'react';
import { MapRenderer, type MapScene } from '../render/MapRenderer';
import type { World } from '../sim/types';

interface Props {
  world: World | null;
  terrain: { data: Uint8ClampedArray; width: number; height: number } | null;
  scene: MapScene;
  onHover: (tile: number, sx: number, sy: number) => void;
  onClick: (tile: number) => void;
  focus?: { x: number; y: number; zoom?: number; nonce: number } | null;
}

/** Interactive canvas map: drag to pan, wheel to zoom about the cursor, click to select. */
export function MapView({ world, terrain, scene, onHover, onClick, focus }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<MapRenderer | null>(null);
  const dirty = useRef(true);
  const anim = useRef<{ x: number; y: number; zoom: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const r = new MapRenderer(canvas);
    rendererRef.current = r;
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (anim.current) {
        const a = anim.current, c = r.cam;
        const W = r.world?.W ?? 1;
        let dx = a.x - c.x; if (dx > W / 2) dx -= W; else if (dx < -W / 2) dx += W;
        c.x += dx * 0.18; c.y += (a.y - c.y) * 0.18; c.zoom += (a.zoom - c.zoom) * 0.18;
        if (Math.abs(dx) < 0.02 && Math.abs(a.y - c.y) < 0.02 && Math.abs(a.zoom - c.zoom) < 0.01) anim.current = null;
        r.clampCam(); dirty.current = true;
      }
      if (dirty.current) { dirty.current = false; r.draw(); }
    };
    loop();
    const ro = new ResizeObserver(() => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr);
      r.dpr = dpr; r.clampCam(); dirty.current = true;
    });
    ro.observe(canvas);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);

  useEffect(() => {
    const r = rendererRef.current!;
    if (world && terrain) { r.setWorld(world, terrain); r.fitWorld(); r.clampCam(); dirty.current = true; }
  }, [world, terrain]);

  useEffect(() => { const r = rendererRef.current!; r.scene = scene; dirty.current = true; }, [scene]);

  useEffect(() => {
    if (!focus) return;
    const r = rendererRef.current!;
    anim.current = { x: focus.x, y: focus.y, zoom: focus.zoom ?? Math.max(r.cam.zoom, 10) };
  }, [focus]);

  // input
  useEffect(() => {
    const canvas = canvasRef.current!;
    const r = rendererRef.current!;
    let drag: { x: number; y: number; moved: boolean } | null = null;
    const pos = (e: MouseEvent) => { const b = canvas.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
    const down = (e: PointerEvent) => { if (e.button !== 0) return; const p = pos(e); drag = { ...p, moved: false }; canvas.setPointerCapture(e.pointerId); anim.current = null; };
    const move = (e: PointerEvent) => {
      const p = pos(e);
      if (drag) {
        const dx = p.x - drag.x, dy = p.y - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
        if (drag.moved) {
          r.cam.x -= dx / r.cam.zoom; r.cam.y -= dy / r.cam.zoom;
          r.clampCam(); dirty.current = true;
          drag.x = p.x; drag.y = p.y;
        }
      }
      onHover(r.tileAt(p.x, p.y), p.x, p.y);
    };
    const up = (e: PointerEvent) => {
      if (drag && !drag.moved) { const p = pos(e); onClick(r.tileAt(p.x, p.y)); }
      drag = null;
    };
    const leave = () => onHover(-1, 0, 0);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      anim.current = null;
      const p = pos(e);
      const before = r.screenToTile(p.x, p.y);
      const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018));
      r.cam.zoom *= f; r.clampCam();
      const after = r.screenToTile(p.x, p.y);
      r.cam.x += before.x - after.x; r.cam.y += before.y - after.y;
      r.clampCam(); dirty.current = true;
    };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointerleave', leave);
    canvas.addEventListener('wheel', wheel, { passive: false });
    return () => {
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('wheel', wheel);
    };
  }, [onHover, onClick]);

  return <canvas ref={canvasRef} className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing" />;
}
