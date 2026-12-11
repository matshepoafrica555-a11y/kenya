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
const FRAME_PATH = (index: number) =>
  `/hero-frames/frame_${String(index).padStart(3, "0")}.webp`;

export const Hero: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageWrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ambientCanvasRef = useRef<HTMLCanvasElement>(null);

  // Cache of preloaded and pre-decoded HTMLImageElements
  const imagesRef = useRef<(HTMLImageElement | null)[]>(
    new Array(TOTAL_FRAMES).fill(null)
  );
  const lastDrawnFrameRef = useRef<number>(-1);
  const targetFrameRef = useRef<number>(0);

  // Smooth scroll scrubbing state
  const targetProgressRef = useRef<number>(0);
  const currentProgressRef = useRef<number>(0);
  const animRafRef = useRef<number | null>(null);

  // Draw a specific frame to canvas with high-quality resampling & mobile/desktop framing
  const renderFrame = useCallback((frameIndex: number, force = false) => {
    const canvas = canvasRef.current;
    if (!canvas || canvas.width === 0 || canvas.height === 0) return;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    // Find exact frame or closest decoded fallback while background frames stream in
    let resolvedIndex = frameIndex;
    let imgToDraw = imagesRef.current[frameIndex];

    if (!imgToDraw || !imgToDraw.complete || imgToDraw.naturalWidth === 0) {
      imgToDraw = null;
      for (let delta = 1; delta < TOTAL_FRAMES; delta++) {
        const prev = frameIndex - delta;
        const next = frameIndex + delta;
        if (
          prev >= 0 &&
          imagesRef.current[prev]?.complete &&
          imagesRef.current[prev]!.naturalWidth > 0
        ) {
          imgToDraw = imagesRef.current[prev];
          resolvedIndex = prev;
          break;
        }
        if (
          next < TOTAL_FRAMES &&
          imagesRef.current[next]?.complete &&
          imagesRef.current[next]!.naturalWidth > 0
        ) {
          imgToDraw = imagesRef.current[next];
          resolvedIndex = next;
          break;
        }
      }
    }

    if (!imgToDraw) return;
    if (!force && lastDrawnFrameRef.current === resolvedIndex) return;

    const width = canvas.width;
    const height = canvas.height;
    const imageWidth = imgToDraw.naturalWidth || 2560;
    const imageHeight = imgToDraw.naturalHeight || 1450;
    const imageRatio = imageWidth / imageHeight;
    const canvasRatio = width / height;

    // Enforce maximum-quality browser resampling on every draw
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    const isPortrait = canvasRatio < 1.05;

    if (isPortrait) {
      // ========================================================
      // MOBILE PORTRAIT OPTIMIZATION:
      // Transparent clear lets the live ambient glow canvas shine
      // above and below the crisp, uncropped 2.5K foreground video.
      // ========================================================
      const ambientCanvas = ambientCanvasRef.current;
      if (ambientCanvas) {
        const ambCtx = ambientCanvas.getContext("2d", { alpha: false });
        if (ambCtx) {
          ambCtx.imageSmoothingEnabled = true;
          ambCtx.imageSmoothingQuality = "medium";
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
          ambCtx.drawImage(imgToDraw, bgX, bgY, bgW, bgH);
        }
      }

      ctx.clearRect(0, 0, width, height);

      const fgWidth = width;
      const fgHeight = width / imageRatio;
      const fgY = (height - fgHeight) / 2;

      ctx.drawImage(imgToDraw, 0, fgY, fgWidth, fgHeight);
    } else {
      // ========================================================
      // DESKTOP & LANDSCAPE OPTIMIZATION:
      // Fullscreen 2.5K QHD cinematic cover across high-DPI displays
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

      ctx.drawImage(imgToDraw, offsetX, offsetY, drawWidth, drawHeight);
    }

    lastDrawnFrameRef.current = resolvedIndex;
  }, []);

  // Resize canvas to full hardware DPR (up to 3x Retina/mobile sharpness)
  const updateCanvasSize = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width * dpr));
    const h = Math.max(1, Math.floor(rect.height * dpr));

    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const ambientCanvas = ambientCanvasRef.current;
    if (ambientCanvas) {
      if (ambientCanvas.width !== 240 || ambientCanvas.height !== 360) {
        ambientCanvas.width = 240;
        ambientCanvas.height = 360;
      }
    }

    const frameToDraw =
      lastDrawnFrameRef.current >= 0
        ? lastDrawnFrameRef.current
        : targetFrameRef.current;
    renderFrame(frameToDraw, true);
  }, [renderFrame]);

  // Progressive keyframe-first preloading + off-thread img.decode()
  useEffect(() => {
    let isCancelled = false;

    const loadSingleFrame = async (index: number): Promise<void> => {
      if (imagesRef.current[index]) return;

      const img = new Image();
      img.decoding = "async";
      img.src = FRAME_PATH(index);

      await new Promise<void>((resolve) => {
        img.onload = () => resolve();
        img.onerror = () => resolve();
      });

      if (isCancelled || img.naturalWidth === 0) return;

      // Pre-decode pixels before storing so canvas drawImage has zero frame stutter
      if (typeof img.decode === "function") {
        try {
          await img.decode();
        } catch {
          // Ignore decode rejections and still allow standard draw
        }
      }

      if (isCancelled) return;
      imagesRef.current[index] = img;

      // Immediately sharpen frame on screen if user is currently scrolled near it
      if (
        (index === 0 && lastDrawnFrameRef.current === -1) ||
        Math.abs(targetFrameRef.current - index) <= 2
      ) {
        renderFrame(targetFrameRef.current, true);
      }
    };

    const preloadAll = async () => {
      // 1. Frame 0 immediately so the first frame paints instantaneously
      await loadSingleFrame(0);
      updateCanvasSize();
      renderFrame(0, true);

      // 2. Priority keyframes across the entire timeline + opening sequence (frames 1-14)
      const prioritySet = new Set<number>();
      for (let i = 1; i <= 14 && i < TOTAL_FRAMES; i++) prioritySet.add(i);
      for (let i = 15; i < TOTAL_FRAMES; i += 5) prioritySet.add(i);
      prioritySet.add(TOTAL_FRAMES - 1);

      await Promise.all(
        Array.from(prioritySet).map((idx) => loadSingleFrame(idx))
      );

      // 3. Stream remaining in-between frames in fast parallel batches
      const remaining: number[] = [];
      for (let i = 1; i < TOTAL_FRAMES; i++) {
        if (!prioritySet.has(i)) remaining.push(i);
      }

      const batchSize = 12;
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
  }, [renderFrame, updateCanvasSize]);

  // Handle Window Resize and Orientation Change
  useEffect(() => {
    updateCanvasSize();
    window.addEventListener("resize", updateCanvasSize, { passive: true });
    window.addEventListener("orientationchange", updateCanvasSize, {
      passive: true,
    });
    return () => {
      window.removeEventListener("resize", updateCanvasSize);
      window.removeEventListener("orientationchange", updateCanvasSize);
    };
  }, [updateCanvasSize]);

  // Always start at top (blank page) on page enter or refresh
  useEffect(() => {
    const prevRestoration =
      "scrollRestoration" in window.history
        ? window.history.scrollRestoration
        : null;
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
    window.dispatchEvent(new Event("scroll"));

    return () => {
      if (prevRestoration && "scrollRestoration" in window.history) {
        window.history.scrollRestoration = prevRestoration;
      }
    };
  }, []);

  // Handle Scroll with smooth frame interpolation and blank-until-scroll reveal
  useEffect(() => {
    const applyRevealOpacity = (progress: number) => {
      if (!stageWrapperRef.current) return;
      // Full blank page at rest (progress === 0), smoothly revealing animation once scrolling begins
      const reveal =
        progress <= 0.002 ? 0 : Math.min(Math.max(progress / 0.04, 0), 1);
      stageWrapperRef.current.style.opacity = String(reveal);
    };

    const tick = () => {
      const target = targetProgressRef.current;
      const current = currentProgressRef.current;
      const diff = target - current;

      if (Math.abs(diff) < 0.0008) {
        currentProgressRef.current = target;
        const finalFrame = Math.min(
          Math.round(target * (TOTAL_FRAMES - 1)),
          TOTAL_FRAMES - 1
        );
        targetFrameRef.current = finalFrame;
        applyRevealOpacity(target);
        renderFrame(finalFrame);
        animRafRef.current = null;
        return;
      }

      currentProgressRef.current = current + diff * 0.28;
      const interpolatedFrame = Math.min(
        Math.round(currentProgressRef.current * (TOTAL_FRAMES - 1)),
        TOTAL_FRAMES - 1
      );
      targetFrameRef.current = interpolatedFrame;
      applyRevealOpacity(currentProgressRef.current);
      renderFrame(interpolatedFrame);

      animRafRef.current = requestAnimationFrame(tick);
    };

    const handleScroll = () => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const scrollableDistance = rect.height - window.innerHeight;

      if (scrollableDistance <= 0) return;

      const progress = Math.min(Math.max(-rect.top / scrollableDistance, 0), 1);
      targetProgressRef.current = progress;

      if (!animRafRef.current) {
        animRafRef.current = requestAnimationFrame(tick);
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    applyRevealOpacity(0);
    handleScroll();

    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (animRafRef.current) cancelAnimationFrame(animRafRef.current);
    };
  }, [renderFrame]);

  return (
    <>
      {/* ========================================================
          1. PURE SCROLLING ANIMATION VIEWPORT (120 2.5K QHD FRAMES)
          - On enter / refresh: 100% full blank screen
          - On scroll: reveals pure 2.5K scrolling animation
         ======================================================== */}
      <section
        ref={containerRef}
        className="relative h-[220vh] sm:h-[260vh] md:h-[280vh] bg-black select-none"
        id="hero-animation-section"
      >
        {/* Sticky Fullscreen Canvas Viewport with 100dvh support for mobile browsers */}
        <div className="sticky top-0 h-screen supports-[height:100dvh]:h-[100dvh] w-full overflow-hidden flex items-center justify-center bg-black">
          <div
            ref={stageWrapperRef}
            style={{ opacity: 0 }}
            className="absolute inset-0 w-full h-full pointer-events-none will-change-[opacity]"
          >
            {/* Ambient blurred reflection layer for mobile portrait */}
            <canvas
              ref={ambientCanvasRef}
              width={240}
              height={360}
              className="absolute inset-0 w-full h-full object-cover blur-3xl opacity-70 scale-125 pointer-events-none md:hidden"
            />

            {/* Primary crisp, full-definition 2.5K video canvas */}
            <canvas
              ref={canvasRef}
              className="relative z-10 w-full h-full pointer-events-none"
            />

            {/* Minimal Subtle Edge Vignette for smooth transitions */}
            <div className="absolute top-0 inset-x-0 h-20 sm:h-24 bg-gradient-to-b from-black/65 to-transparent pointer-events-none z-20" />
            <div className="absolute bottom-0 inset-x-0 h-20 sm:h-24 bg-gradient-to-t from-black/75 to-transparent pointer-events-none z-20" />
          </div>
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
