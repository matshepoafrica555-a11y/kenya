"use client";

import React, { useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ShieldCheck,
  Award,
  Sparkles,
  Globe,
} from "lucide-react";

const TOTAL_FRAMES = 120;

const getFrameUrl = (index: number, useMobileSet: boolean) => {
  const padded = String(index).padStart(3, "0");
  return useMobileSet
    ? `/hero-frames/mobile/frame_${padded}.webp`
    : `/hero-frames/frame_${padded}.webp`;
};

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

// Dynamic subject-safe horizontal framing for mobile portrait screens:
// Keeps pouring droplets & concrete monument large (~40% height) while widening cleanly
// during the close-up text reveal so "MATSHEPO" is never clipped.
const getMobileCropAspect = (progress: number) => {
  const wideMid =
    smoothstep(0.18, 0.34, progress) * (1 - smoothstep(0.5, 0.7, progress));
  const base =
    1.12 * (1 - smoothstep(0.5, 0.75, progress)) +
    1.15 * smoothstep(0.5, 0.75, progress);
  return base + wideMid * (1.62 - base);
};

export const Hero: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const stickyViewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ambientCanvasRef = useRef<HTMLCanvasElement>(null);

  // Cache of preloaded HTMLImageElements
  const imagesRef = useRef<(HTMLImageElement | null)[]>(
    new Array(TOTAL_FRAMES).fill(null)
  );
  const useMobileSetRef = useRef<boolean>(false);
  const isCoarsePointerRef = useRef<boolean>(false);
  const lastViewportRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const lastRenderedValueRef = useRef<number>(-1);
  const targetProgressRef = useRef<number>(0);
  const currentProgressRef = useRef<number>(0);
  const animRafRef = useRef<number | null>(null);
  const lastTickTimeRef = useRef<number>(0);

  // Resolve exact frame or nearest ready fallback while frames stream in
  const resolveReadyFrame = useCallback((frameIndex: number) => {
    const exact = imagesRef.current[frameIndex];
    if (exact && exact.complete && exact.naturalWidth > 0) {
      return { img: exact, index: frameIndex };
    }
    for (let delta = 1; delta < TOTAL_FRAMES; delta++) {
      const prev = frameIndex - delta;
      if (
        prev >= 0 &&
        imagesRef.current[prev]?.complete &&
        imagesRef.current[prev]!.naturalWidth > 0
      ) {
        return { img: imagesRef.current[prev]!, index: prev };
      }
      const next = frameIndex + delta;
      if (
        next < TOTAL_FRAMES &&
        imagesRef.current[next]?.complete &&
        imagesRef.current[next]!.naturalWidth > 0
      ) {
        return { img: imagesRef.current[next]!, index: next };
      }
    }
    return null;
  }, []);

  // Draw fractional frame (0 .. TOTAL_FRAMES - 1) with sub-frame crossfading
  const renderExactFrame = useCallback(
    (exactFrameValue: number, force = false) => {
      const canvas = canvasRef.current;
      if (!canvas || canvas.width === 0 || canvas.height === 0) return;

      const ctx = canvas.getContext("2d", { alpha: true });
      if (!ctx) return;

      const clamped = Math.min(Math.max(exactFrameValue, 0), TOTAL_FRAMES - 1);
      const progress = clamped / (TOTAL_FRAMES - 1);
      const baseIndex = Math.floor(clamped);
      const nextIndex = Math.min(baseIndex + 1, TOTAL_FRAMES - 1);
      const blend = clamped - baseIndex;

      const baseResolved = resolveReadyFrame(baseIndex);
      if (!baseResolved) return;

      // Skip redundant redraws when visual output hasn't meaningfully shifted
      const quantizedValue = Math.round(clamped * 20) / 20;
      if (!force && lastRenderedValueRef.current === quantizedValue) return;

      const nextImg =
        nextIndex !== baseIndex ? imagesRef.current[nextIndex] : null;
      const canBlendNext =
        blend > 0.03 &&
        nextImg &&
        nextImg.complete &&
        nextImg.naturalWidth > 0 &&
        baseResolved.index === baseIndex;

      const width = canvas.width;
      const height = canvas.height;
      const imageWidth = baseResolved.img.naturalWidth || 1920;
      const imageHeight = baseResolved.img.naturalHeight || 1088;
      const imageRatio = imageWidth / imageHeight;
      const canvasRatio = width / height;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      const isPortrait = canvasRatio < 1.05;

      if (isPortrait) {
        // ========================================================
        // MOBILE PORTRAIT OPTIMIZATION:
        // 1. Lightweight 48x80 live ambient backdrop
        // 2. Dynamic subject-safe center crop (no text cut-off, ~40% tall)
        // 3. Soft feathered top/bottom edges blending into ambient glow
        // ========================================================
        const ambientCanvas = ambientCanvasRef.current;
        if (ambientCanvas) {
          const ambCtx = ambientCanvas.getContext("2d", { alpha: false });
          if (ambCtx) {
            ambCtx.imageSmoothingEnabled = true;
            ambCtx.imageSmoothingQuality = "low";
            const ambW = ambientCanvas.width;
            const ambH = ambientCanvas.height;
            const ambRatio = ambW / ambH;
            let bgW = ambW;
            let bgH = ambH;
            let bgX = 0;
            let bgY = 0;

            if (ambRatio > imageRatio) {
              bgH = ambW / imageRatio;
              bgY = (ambH - bgH) / 2;
            } else {
              bgW = ambH * imageRatio;
              bgX = (ambW - bgW) / 2;
            }
            ambCtx.drawImage(baseResolved.img, bgX, bgY, bgW, bgH);
          }
        }

        ctx.clearRect(0, 0, width, height);

        const targetAspect = getMobileCropAspect(progress);
        const cropW = Math.min(imageWidth, Math.round(imageHeight * targetAspect));
        const cropX = Math.round((imageWidth - cropW) / 2);
        const actualAspect = cropW / imageHeight;

        const fgWidth = width;
        const fgHeight = Math.round(width / actualAspect);
        const fgY = Math.round((height - fgHeight) / 2);

        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
        ctx.drawImage(
          baseResolved.img,
          cropX,
          0,
          cropW,
          imageHeight,
          0,
          fgY,
          fgWidth,
          fgHeight
        );

        if (canBlendNext && nextImg) {
          const nextIw = nextImg.naturalWidth || imageWidth;
          const nextIh = nextImg.naturalHeight || imageHeight;
          const nextCropW = Math.min(nextIw, Math.round(nextIh * targetAspect));
          const nextCropX = Math.round((nextIw - nextCropW) / 2);

          ctx.globalAlpha = blend;
          ctx.drawImage(
            nextImg,
            nextCropX,
            0,
            nextCropW,
            nextIh,
            0,
            fgY,
            fgWidth,
            fgHeight
          );
          ctx.globalAlpha = 1;
        }

        // Feather top & bottom 5% of foreground video seamlessly into ambient glow
        const featherH = Math.max(14, Math.round(fgHeight * 0.05));
        ctx.globalCompositeOperation = "destination-out";

        const topGrad = ctx.createLinearGradient(0, fgY, 0, fgY + featherH);
        topGrad.addColorStop(0, "rgba(0,0,0,1)");
        topGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = topGrad;
        ctx.fillRect(0, fgY, fgWidth, featherH);

        const bottomStart = fgY + fgHeight - featherH;
        const botGrad = ctx.createLinearGradient(
          0,
          bottomStart,
          0,
          fgY + fgHeight
        );
        botGrad.addColorStop(0, "rgba(0,0,0,0)");
        botGrad.addColorStop(1, "rgba(0,0,0,1)");
        ctx.fillStyle = botGrad;
        ctx.fillRect(0, bottomStart, fgWidth, featherH + 2);

        ctx.globalCompositeOperation = "source-over";
      } else {
        // ========================================================
        // DESKTOP & LANDSCAPE:
        // Fullscreen crisp cover with sub-frame crossfading
        // ========================================================
        let drawWidth = width;
        let drawHeight = height;
        let offsetX = 0;
        let offsetY = 0;

        if (canvasRatio > imageRatio) {
          drawHeight = width / imageRatio;
          offsetY = (height - drawHeight) / 2;
        } else {
          drawWidth = height * imageRatio;
          offsetX = (width - drawWidth) / 2;
        }

        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
        ctx.drawImage(baseResolved.img, offsetX, offsetY, drawWidth, drawHeight);

        if (canBlendNext && nextImg) {
          ctx.globalAlpha = blend;
          ctx.drawImage(nextImg, offsetX, offsetY, drawWidth, drawHeight);
          ctx.globalAlpha = 1;
        }
      }

      lastRenderedValueRef.current = quantizedValue;
    },
    [resolveReadyFrame]
  );

  // Sync canvas size cleanly while ignoring minor mobile URL-bar height shifts
  const updateCanvasSize = useCallback(
    (forceResize = false) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const prev = lastViewportRef.current;
      const widthChanged = Math.abs(rect.width - prev.w) >= 2;
      const heightChangedSignificantly = Math.abs(rect.height - prev.h) >= 140;

      if (
        !forceResize &&
        canvas.width > 0 &&
        !widthChanged &&
        !heightChangedSignificantly
      ) {
        return;
      }

      lastViewportRef.current = { w: rect.width, h: rect.height };

      const isPortrait = rect.width < rect.height;
      const dpr = Math.min(window.devicePixelRatio || 1, isPortrait ? 2 : 3);
      const w = Math.max(1, Math.floor(rect.width * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));

      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      const ambientCanvas = ambientCanvasRef.current;
      if (ambientCanvas) {
        if (ambientCanvas.width !== 48 || ambientCanvas.height !== 80) {
          ambientCanvas.width = 48;
          ambientCanvas.height = 80;
        }
      }

      const exact = currentProgressRef.current * (TOTAL_FRAMES - 1);
      renderExactFrame(exact, true);
    },
    [renderExactFrame]
  );

  // Progressive keyframe-first preloading (serves mobile HD frames on phones)
  useEffect(() => {
    let isCancelled = false;
    useMobileSetRef.current = window.innerWidth < 768;
    isCoarsePointerRef.current = window.matchMedia("(pointer: coarse)").matches;

    const loadSingleFrame = async (index: number): Promise<void> => {
      if (imagesRef.current[index]) return;

      const img = new Image();
      img.decoding = "async";
      img.src = getFrameUrl(index, useMobileSetRef.current);

      await new Promise<void>((resolve) => {
        img.onload = () => resolve();
        img.onerror = () => resolve();
      });

      if (isCancelled || img.naturalWidth === 0) return;

      if (typeof img.decode === "function") {
        try {
          await img.decode();
        } catch {
          // Safe fallback if browser skips decode
        }
      }

      if (isCancelled) return;
      imagesRef.current[index] = img;

      const currentExact = currentProgressRef.current * (TOTAL_FRAMES - 1);
      if (
        (index === 0 && lastRenderedValueRef.current === -1) ||
        Math.abs(currentExact - index) <= 2.5
      ) {
        renderExactFrame(currentExact, true);
      }
    };

    const preloadAll = async () => {
      // 1. Frame 0 immediately so hero paints on first frame
      await loadSingleFrame(0);
      updateCanvasSize(true);
      renderExactFrame(currentProgressRef.current * (TOTAL_FRAMES - 1), true);

      // 2. Priority keyframes across full timeline + opening splash sequence
      const prioritySet = new Set<number>();
      for (let i = 1; i <= 15 && i < TOTAL_FRAMES; i++) prioritySet.add(i);
      for (let i = 18; i < TOTAL_FRAMES; i += 4) prioritySet.add(i);
      prioritySet.add(TOTAL_FRAMES - 1);

      await Promise.all(
        Array.from(prioritySet).map((idx) => loadSingleFrame(idx))
      );

      // 3. Stream remaining frames in parallel batches
      const remaining: number[] = [];
      for (let i = 1; i < TOTAL_FRAMES; i++) {
        if (!prioritySet.has(i)) remaining.push(i);
      }

      const batchSize = useMobileSetRef.current ? 8 : 12;
      for (let i = 0; i < remaining.length; i += batchSize) {
        if (isCancelled) break;
        const batch = remaining.slice(i, i + batchSize);
        await Promise.all(batch.map((idx) => loadSingleFrame(idx)));
      }
    };

    preloadAll();

    return () => {
      isCancelled = true;
    };
  }, [renderExactFrame, updateCanvasSize]);

  // Observe real viewport size & orientation changes
  useEffect(() => {
    const handleResize = () => updateCanvasSize(false);
    const handleOrientation = () => {
      setTimeout(() => updateCanvasSize(true), 120);
    };

    updateCanvasSize(true);
    window.addEventListener("resize", handleResize, { passive: true });
    window.addEventListener("orientationchange", handleOrientation, {
      passive: true,
    });

    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("orientationchange", handleOrientation);
    };
  }, [updateCanvasSize]);

  // Frame-rate-independent damped scroll loop tuned for both touch & desktop
  useEffect(() => {
    const computeScrollProgress = () => {
      if (!containerRef.current) return 0;
      const rect = containerRef.current.getBoundingClientRect();
      const viewportHeight =
        stickyViewportRef.current?.getBoundingClientRect().height ||
        window.innerHeight;
      const scrollableDistance = rect.height - viewportHeight;
      if (scrollableDistance <= 0) return 0;
      return Math.min(Math.max(-rect.top / scrollableDistance, 0), 1);
    };

    const initialProgress = computeScrollProgress();
    targetProgressRef.current = initialProgress;
    currentProgressRef.current = initialProgress;
    renderExactFrame(initialProgress * (TOTAL_FRAMES - 1), true);

    const tick = (now: number) => {
      const lastTime = lastTickTimeRef.current || now;
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTickTimeRef.current = now;

      const target = targetProgressRef.current;
      const current = currentProgressRef.current;
      const diff = target - current;

      // Snappier touch tracking on phones; silky inertia smoothing on desktop wheel
      const speed = isCoarsePointerRef.current ? 24 : 14;
      const factor = 1 - Math.exp(-speed * dt);

      if (Math.abs(diff) < 0.0004) {
        currentProgressRef.current = target;
        renderExactFrame(target * (TOTAL_FRAMES - 1));
        animRafRef.current = null;
        lastTickTimeRef.current = 0;
        return;
      }

      currentProgressRef.current = current + diff * factor;
      renderExactFrame(currentProgressRef.current * (TOTAL_FRAMES - 1));
      animRafRef.current = requestAnimationFrame(tick);
    };

    const handleScroll = () => {
      targetProgressRef.current = computeScrollProgress();
      if (!animRafRef.current) {
        lastTickTimeRef.current = performance.now();
        animRafRef.current = requestAnimationFrame(tick);
      }
    };

    const handleTouchStart = () => {
      isCoarsePointerRef.current = true;
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("touchstart", handleTouchStart, { passive: true });

    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("touchstart", handleTouchStart);
      if (animRafRef.current) cancelAnimationFrame(animRafRef.current);
    };
  }, [renderExactFrame]);

  return (
    <>
      {/* ========================================================
          1. PURE SCROLLING ANIMATION VIEWPORT (120 FRAMES)
          - Desktop: Fullscreen 1080p cinematic cover
          - Mobile: Dynamic subject framing + feathered live ambient glow
         ======================================================== */}
      <section
        ref={containerRef}
        className="relative h-[240vh] sm:h-[310vh] md:h-[380vh] bg-[#030712] select-none"
        id="hero-animation-section"
      >
        {/* Sticky Fullscreen Canvas Viewport with 100dvh support for mobile browsers */}
        <div
          ref={stickyViewportRef}
          className="sticky top-0 h-screen supports-[height:100dvh]:h-[100dvh] w-full overflow-hidden flex items-center justify-center bg-[#030712]"
        >
          {/* Lightweight 48x80 ambient reflection layer for mobile portrait */}
          <canvas
            ref={ambientCanvasRef}
            width={48}
            height={80}
            className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-80 scale-125 pointer-events-none md:hidden"
          />

          {/* Primary crisp foreground canvas */}
          <canvas
            ref={canvasRef}
            className="relative z-10 w-full h-full pointer-events-none"
          />

          {/* Minimal Subtle Edge Vignette for smooth transitions */}
          <div className="absolute top-0 inset-x-0 h-16 sm:h-24 bg-gradient-to-b from-[#030712]/60 to-transparent pointer-events-none z-20" />
          <div className="absolute bottom-0 inset-x-0 h-16 sm:h-24 bg-gradient-to-t from-[#030712]/70 to-transparent pointer-events-none z-20" />
        </div>
      </section>

      {/* ========================================================
          2. HERO CONTENT SECTION (SHOWS DIRECTLY AFTER ANIMATION)
          Headline, Value Proposition, Action CTAs & Trust Badges
         ======================================================== */}
      <section
        id="hero-content"
        className="relative bg-gradient-to-b from-white via-[#F5F8FC] to-[#EEF4FB] pt-12 pb-16 sm:pt-16 sm:pb-20 lg:pt-20 lg:pb-24 overflow-hidden border-b border-slate-200/60"
      >
        {/* Architectural Grid Background Pattern */}
        <div className="absolute inset-0 opacity-[0.03] pointer-events-none bg-[radial-gradient(#0875C9_1px,transparent_1px)] [background-size:24px_24px]" />

        <div className="container-custom relative z-10">
          <div className="max-w-4xl space-y-5 sm:space-y-6">
            {/* Location / Industry Tag */}
            <div className="inline-flex items-center gap-2 px-3 sm:px-3.5 py-1.5 rounded-full bg-blue-50 border border-blue-200/60 text-[#0875C9] text-[11px] sm:text-xs font-bold tracking-wide">
              <span className="w-2 h-2 rounded-full bg-[#0875C9] animate-ping" />
              <span>CONSTRUCTION CHEMICALS MANUFACTURING • NAIROBI, KENYA</span>
            </div>

            {/* Main Headline */}
            <div className="space-y-2">
              <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-black text-[#073B69] tracking-tight leading-[1.1]">
                SOME BONDS <br />
                <span className="text-[#0875C9]">ARE FOREVER.</span>
              </h1>
              <p className="text-base sm:text-lg lg:text-xl font-bold text-[#172333] pt-1">
                Advanced Construction Chemicals for Stronger, More Durable
                Buildings.
              </p>
            </div>

            {/* Supporting Description */}
            <p className="text-slate-600 text-xs sm:text-sm md:text-base leading-relaxed max-w-2xl">
              From high-performance tile adhesives to plasters &amp; flooring
              systems and reliable waterproofing systems, Matshepo Africa
              delivers quality construction solutions designed for modern
              building projects across residential, commercial, and industrial
              developments.
            </p>

            {/* Primary & Secondary Action Buttons */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
              <Link
                href="/products"
                className="btn-yellow px-6 sm:px-7 py-3 sm:py-3.5 rounded-xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-sm text-center"
              >
                <span>EXPLORE OUR PRODUCTS</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/contact"
                className="px-5 sm:px-6 py-3 sm:py-3.5 rounded-xl text-xs sm:text-sm font-bold border-2 border-[#0875C9] text-[#0875C9] hover:bg-blue-50/60 transition-colors flex items-center justify-center gap-2 text-center"
              >
                <span>CONTACT US</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            {/* Four Trust Badges */}
            <div className="pt-6 border-t border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 max-w-4xl">
              <div className="flex items-center gap-2.5 text-xs text-slate-700 font-semibold bg-white/80 p-3 rounded-xl border border-slate-100 shadow-xs">
                <div className="w-7 h-7 rounded-lg bg-blue-50 text-[#0875C9] flex items-center justify-center shrink-0">
                  <Globe className="w-4 h-4" />
                </div>
                <span className="leading-tight">
                  International Quality Standards
                </span>
              </div>
              <div className="flex items-center gap-2.5 text-xs text-slate-700 font-semibold bg-white/80 p-3 rounded-xl border border-slate-100 shadow-xs">
                <div className="w-7 h-7 rounded-lg bg-sky-50 text-[#073B69] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <span className="leading-tight">Exceptional Durability</span>
              </div>
              <div className="flex items-center gap-2.5 text-xs text-slate-700 font-semibold bg-white/80 p-3 rounded-xl border border-slate-100 shadow-xs">
                <div className="w-7 h-7 rounded-lg bg-teal-50 text-[#0795A5] flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <span className="leading-tight">Sustainable Solutions</span>
              </div>
              <div className="flex items-center gap-2.5 text-xs text-slate-700 font-semibold bg-white/80 p-3 rounded-xl border border-slate-100 shadow-xs">
                <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                  <Award className="w-4 h-4" />
                </div>
                <span className="leading-tight">Trusted by Professionals</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
};
