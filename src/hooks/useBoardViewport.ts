import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';

export interface UseBoardViewportOptions {
  baseBoardSize?: number;
  minZoom?: number;
  maxZoom?: number;
}

export function useBoardViewport(options: UseBoardViewportOptions = {}) {
  const BASE_BOARD_SIZE = options.baseBoardSize ?? 760;
  const MIN_ZOOM = options.minZoom ?? 0.7;
  const MAX_ZOOM = options.maxZoom ?? 2.5;

  const boardMeasureRef = useRef<HTMLDivElement | null>(null);
  const boardViewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(BASE_BOARD_SIZE);
  const [zoom, setZoom] = useState<number>(1);
  const [isPinching, setIsPinching] = useState(false);
  const [isDraggingPan, setIsDraggingPan] = useState(false);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1);
  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, scrollLeft: 0, scrollTop: 0 });
  const suppressClickRef = useRef(false);
  const suppressClickTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });

  useEffect(() => {
    return () => {
      if (suppressClickTimerRef.current !== null) {
        window.clearTimeout(suppressClickTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const el = boardMeasureRef.current;
    if (!el) return;
    const measure = () => {
      const nextWidth = Math.max(240, Math.floor(el.clientWidth));
      setViewportWidth(nextWidth);
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => measure());
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const fitScale = Math.min(1.08, Math.max(0.32, viewportWidth / BASE_BOARD_SIZE));
  const fittedBoardPx = Math.round(BASE_BOARD_SIZE * fitScale);
  const effectiveScale = Number((fitScale * zoom).toFixed(4));
  const renderedBoardPx = Math.round(BASE_BOARD_SIZE * effectiveScale);
  const zoomSpacerPx = Math.max(fittedBoardPx, renderedBoardPx);
  const zoomOffsetPx =
    renderedBoardPx < fittedBoardPx ? Math.round((fittedBoardPx - renderedBoardPx) / 2) : 0;
  const zoomPercent = Math.round(zoom * 100);
  const isDefaultZoom = Math.abs(zoom - 1) < 0.01;
  const zoomRef = useRef<number>(zoom);
  zoomRef.current = zoom;

  const clampZoom = useCallback(
    (val: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(val.toFixed(2)))),
    [MIN_ZOOM, MAX_ZOOM]
  );

  const applyZoomCentered = useCallback(
    (nextZoomRaw: number) => {
      const nextZoom = clampZoom(nextZoomRaw);
      const prevZoom = zoomRef.current;
      if (nextZoom === prevZoom) return;
      const vp = boardViewportRef.current;
      if (!vp) {
        setZoom(nextZoom);
        return;
      }
      const prevRendered = Math.max(1, BASE_BOARD_SIZE * fitScale * prevZoom);
      const nextRendered = BASE_BOARD_SIZE * fitScale * nextZoom;
      const prevOffset =
        prevRendered < fittedBoardPx ? (fittedBoardPx - prevRendered) / 2 : 0;
      const centerRelX = (vp.scrollLeft + vp.clientWidth / 2 - prevOffset) / prevRendered;
      const centerRelY = (vp.scrollTop + vp.clientHeight / 2 - prevOffset) / prevRendered;
      setZoom(nextZoom);
      if (nextZoom <= 1.01) {
        vp.scrollTo({ top: 0, left: 0 });
      } else {
        requestAnimationFrame(() => {
          vp.scrollTo({
            left: Math.max(0, centerRelX * nextRendered - vp.clientWidth / 2),
            top: Math.max(0, centerRelY * nextRendered - vp.clientHeight / 2),
          });
        });
      }
    },
    [BASE_BOARD_SIZE, clampZoom, fitScale, fittedBoardPx]
  );

  const handleZoomIn = useCallback(
    () => applyZoomCentered(zoomRef.current + 0.25),
    [applyZoomCentered]
  );
  const handleZoomOut = useCallback(
    () => applyZoomCentered(zoomRef.current - 0.25),
    [applyZoomCentered]
  );
  const handleZoomReset = useCallback(() => {
    setZoom(1);
    boardViewportRef.current?.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
  }, []);

  const toggleZoomAtPoint = useCallback(
    (clientX: number, clientY: number) => {
      const vp = boardViewportRef.current;
      if (!vp) return;
      if (zoomRef.current > 1.15) {
        setZoom(1);
        vp.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
        return;
      }
      const rect = vp.getBoundingClientRect();
      const curRendered = BASE_BOARD_SIZE * fitScale * zoomRef.current;
      const curOffset = curRendered < fittedBoardPx ? Math.round((fittedBoardPx - curRendered) / 2) : 0;
      const relX =
        (clientX - rect.left + vp.scrollLeft - curOffset) / Math.max(1, curRendered);
      const relY =
        (clientY - rect.top + vp.scrollTop - curOffset) / Math.max(1, curRendered);
      const targetZoom = 1.9;
      const nextRendered = BASE_BOARD_SIZE * fitScale * targetZoom;
      setZoom(targetZoom);
      requestAnimationFrame(() => {
        vp.scrollTo({
          left: Math.max(0, relX * nextRendered - rect.width / 2),
          top: Math.max(0, relY * nextRendered - rect.height / 2),
          behavior: 'smooth',
        });
      });
    },
    [BASE_BOARD_SIZE, fitScale, fittedBoardPx]
  );

  const handleTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (e.touches.length === 2) {
        setIsPinching(true);
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        pinchStartDistRef.current = Math.hypot(dx, dy);
        pinchStartZoomRef.current = zoomRef.current;
        return;
      }
      if (e.touches.length === 1) {
        const now = Date.now();
        const touch = e.touches[0];
        const dt = now - lastTapRef.current.time;
        const dist = Math.hypot(
          touch.clientX - lastTapRef.current.x,
          touch.clientY - lastTapRef.current.y
        );
        if (dt > 0 && dt < 280 && dist < 34) {
          toggleZoomAtPoint(touch.clientX, touch.clientY);
          lastTapRef.current = { time: 0, x: 0, y: 0 };
        } else {
          lastTapRef.current = { time: now, x: touch.clientX, y: touch.clientY };
        }
      }
    },
    [toggleZoomAtPoint]
  );

  const handleTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (e.touches.length === 2 && pinchStartDistRef.current) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        const ratio = dist / pinchStartDistRef.current;
        setZoom(clampZoom(pinchStartZoomRef.current * ratio));
      }
    },
    [clampZoom]
  );

  const handleTouchEnd = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchStartDistRef.current = null;
      setIsPinching(false);
    }
  }, []);

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || zoomRef.current <= 1.02) return;
    const vp = boardViewportRef.current;
    if (!vp) return;
    dragStateRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: vp.scrollLeft,
      scrollTop: vp.scrollTop,
    };
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st.active) return;
    const vp = boardViewportRef.current;
    if (!vp) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (!st.moved && Math.hypot(dx, dy) > 6) {
      st.moved = true;
      setIsDraggingPan(true);
    }
    if (st.moved) {
      vp.scrollLeft = st.scrollLeft - dx;
      vp.scrollTop = st.scrollTop - dy;
    }
  }, []);

  const handlePointerUp = useCallback(() => {
    if (dragStateRef.current.moved) {
      suppressClickRef.current = true;
      if (suppressClickTimerRef.current !== null) {
        window.clearTimeout(suppressClickTimerRef.current);
      }
      suppressClickTimerRef.current = window.setTimeout(() => {
        suppressClickTimerRef.current = null;
        suppressClickRef.current = false;
      }, 60);
    }
    dragStateRef.current.active = false;
    dragStateRef.current.moved = false;
    setIsDraggingPan(false);
  }, []);

  useEffect(() => {
    const el = boardViewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.12 : -0.12;
        setZoom((z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number((z + delta).toFixed(2)))));
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === '+' || e.key === '=') {
        setZoom((z) => Math.min(MAX_ZOOM, Number((z + 0.25).toFixed(2))));
      } else if (e.key === '-' || e.key === '_') {
        setZoom((z) => Math.max(MIN_ZOOM, Number((z - 0.25).toFixed(2))));
      } else if (e.key === '0') {
        setZoom(1);
        el.scrollTo({ top: 0, left: 0 });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      el.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [MIN_ZOOM, MAX_ZOOM]);

  return {
    BASE_BOARD_SIZE,
    MIN_ZOOM,
    MAX_ZOOM,
    boardMeasureRef,
    boardViewportRef,
    zoom,
    zoomPercent,
    isDefaultZoom,
    isPinching,
    isDraggingPan,
    fittedBoardPx,
    effectiveScale,
    renderedBoardPx,
    zoomSpacerPx,
    zoomOffsetPx,
    suppressClickRef,
    handleZoomIn,
    handleZoomOut,
    handleZoomReset,
    toggleZoomAtPoint,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
  };
}
