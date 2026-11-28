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
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ambientCanvasRef = useRef<HTMLCanvasElement>(null);

  // Cache of preloaded HTMLImageElements
  const imagesRef = useRef<(HTMLImageElement | null)[]>(
    new Array(TOTAL_FRAMES).fill(null)
  );
  const lastDrawnFrameRef = useRef<number>(-1);
  const rafIdRef = useRef<number | null>(null);

  // Draw a specific frame to canvas with intelligent mobile portrait & desktop landscape framing
  const renderFrame = useCallback((frameIndex: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    // Find the closest available image if target frame is still downloading
    let imgToDraw = imagesRef.current[frameIndex];
    if (!imgToDraw || !imgToDraw.complete) {
      if (
        lastDrawnFrameRef.current >= 0 &&
        imagesRef.current[lastDrawnFrameRef.current]?.complete
      ) {
        imgToDraw = imagesRef.current[lastDrawnFrameRef.current];
      } else {
        for (let delta = 1; delta < TOTAL_FRAMES; delta++) {
          const prev = frameIndex - delta;
          const next = frameIndex + delta;
          if (prev >= 0 && imagesRef.current[prev]?.complete) {
            imgToDraw = imagesRef.current[prev];
            break;
          }
          if (next < TOTAL_FRAMES && imagesRef.current[next]?.complete) {
            imgToDraw = imagesRef.current[next];
            break;
          }
        }
      }
    }

    if (!imgToDraw || !imgToDraw.complete) return;

    const width = canvas.width;
    const height = canvas.height;
    const imageWidth = imgToDraw.naturalWidth || 1920;
    const imageHeight = imgToDraw.naturalHeight || 1088;
    const imageRatio = imageWidth / imageHeight;
    const canvasRatio = width / height;

    // Detect mobile portrait orientation (tall screen)
    const isPortrait = canvasRatio < 1.05;

    if (isPortrait) {
      // ========================================================
      // MOBILE PORTRAIT OPTIMIZATION:
      // Zero crop! 100% of the video width is visible.
      // "MATSHEPO AFRICA", cranes, and splashes are completely in-frame.
      // Rendered at native Full-HD resolution (no 5x digital zoom degradation).
      // ========================================================

      // 1. Draw ambient background reflection on the ambient canvas
      const ambientCanvas = ambientCanvasRef.current;
      if (ambientCanvas) {
        const ambCtx = ambientCanvas.getContext("2d", { alpha: false });
        if (ambCtx) {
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

      // 2. Clear main canvas with solid dark studio backdrop
      ctx.fillStyle = "#030712";
      ctx.fillRect(0, 0, width, height);

      // 3. Render crisp foreground video fitted across full mobile screen width
      const fgWidth = width;
      const fgHeight = width / imageRatio;
      const fgY = (height - fgHeight) / 2;

      ctx.drawImage(imgToDraw, 0, fgY, fgWidth, fgHeight);
    } else {
      // ========================================================
      // DESKTOP & LANDSCAPE OPTIMIZATION:
      // Fullscreen cinematic cover across 16:9 / ultrawide displays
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

    lastDrawnFrameRef.current = frameIndex;
  }, []);

  // Resize canvas according to display width & devicePixelRatio
  const updateCanvasSize = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.floor(rect.width * dpr);
    const h = Math.floor(rect.height * dpr);

    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    // Keep ambient canvas lightweight (240x320) for lightning-fast GPU-blurred compositing
    const ambientCanvas = ambientCanvasRef.current;
    if (ambientCanvas) {
      if (ambientCanvas.width !== 240 || ambientCanvas.height !== 320) {
        ambientCanvas.width = 240;
        ambientCanvas.height = 320;
      }
    }

    if (lastDrawnFrameRef.current >= 0) {
      renderFrame(lastDrawnFrameRef.current);
    }
  }, [renderFrame]);

  // Preload frames progressively
  useEffect(() => {
    let isCancelled = false;

    const loadSingleFrame = (index: number): Promise<void> => {
      return new Promise((resolve) => {
        if (imagesRef.current[index]) {
          resolve();
          return;
        }
        const img = new Image();
        img.src = FRAME_PATH(index);
        img.onload = () => {
          if (!isCancelled) {
            imagesRef.current[index] = img;
            if (index === 0 && lastDrawnFrameRef.current === -1) {
              renderFrame(0);
            }
          }
          resolve();
        };
        img.onerror = () => {
          resolve();
        };
      });
    };

    const preloadAll = async () => {
      // 1. Immediately preload the first frame so it shows up instantly
      await loadSingleFrame(0);
      updateCanvasSize();
      renderFrame(0);

      // 2. Preload the first batch of frames (1-20) for responsive initial scrolling
      const initialBatch = [];
      for (let i = 1; i <= 20 && i < TOTAL_FRAMES; i++) {
        initialBatch.push(loadSingleFrame(i));
      }
      await Promise.all(initialBatch);

      // 3. Preload remaining frames in smooth background batches
      const remainingBatches: number[][] = [];
      let currentBatch: number[] = [];
      for (let i = 21; i < TOTAL_FRAMES; i++) {
        currentBatch.push(i);
        if (currentBatch.length >= 8) {
          remainingBatches.push(currentBatch);
          currentBatch = [];
        }
      }
      if (currentBatch.length > 0) remainingBatches.push(currentBatch);

      for (const batch of remainingBatches) {
        if (isCancelled) break;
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

  // Handle Scroll to update animation frames smoothly
  useEffect(() => {
    const handleScroll = () => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const scrollableDistance = rect.height - window.innerHeight;

      if (scrollableDistance <= 0) return;

      const progress = Math.min(Math.max(-rect.top / scrollableDistance, 0), 1);
      const targetFrame = Math.min(
        Math.floor(progress * (TOTAL_FRAMES - 1)),
        TOTAL_FRAMES - 1
      );

      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current);
      }

      rafIdRef.current = requestAnimationFrame(() => {
        renderFrame(targetFrame);
      });
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll(); // Initial check

    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
    };
  }, [renderFrame]);

  return (
    <>
      {/* ========================================================
          1. PURE SCROLLING ANIMATION VIEWPORT (120 FRAMES)
          - Desktop: Fullscreen 16:9 cinematic cover
          - Mobile: Uncropped 100% width high-definition fit with ambient glow
         ======================================================== */}
      <section
        ref={containerRef}
        className="relative h-[220vh] sm:h-[260vh] md:h-[280vh] bg-[#030712] select-none"
        id="hero-animation-section"
      >
        {/* Sticky Fullscreen Canvas Viewport with 100dvh support for mobile browsers */}
        <div className="sticky top-0 h-screen supports-[height:100dvh]:h-[100dvh] w-full overflow-hidden flex items-center justify-center bg-[#030712]">
          {/* Ambient blurred reflection layer for mobile portrait */}
          <canvas
            ref={ambientCanvasRef}
            width={240}
            height={320}
            className="absolute inset-0 w-full h-full object-cover blur-3xl opacity-50 scale-125 pointer-events-none md:hidden"
          />

          {/* Primary crisp, full-definition video canvas */}
          <canvas
            ref={canvasRef}
            className="relative z-10 w-full h-full pointer-events-none"
          />

          {/* Minimal Subtle Edge Vignette for smooth transitions */}
          <div className="absolute top-0 inset-x-0 h-20 sm:h-24 bg-gradient-to-b from-[#030712]/70 to-transparent pointer-events-none z-20" />
          <div className="absolute bottom-0 inset-x-0 h-20 sm:h-24 bg-gradient-to-t from-[#030712]/80 to-transparent pointer-events-none z-20" />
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
