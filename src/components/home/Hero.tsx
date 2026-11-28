"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ShieldCheck,
  Award,
  Sparkles,
  Globe,
  Play,
  Pause,
  ChevronDown,
  Layers,
  Droplets,
  Building2,
} from "lucide-react";

const TOTAL_FRAMES = 120;
const FRAME_PATH = (index: number) =>
  `/hero-frames/frame_${String(index).padStart(3, "0")}.webp`;

export const Hero: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Animation & Frame tracking
  const [currentFrame, setCurrentFrame] = useState(0);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [loadedCount, setLoadedCount] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // Cache of preloaded HTMLImageElements
  const imagesRef = useRef<(HTMLImageElement | null)[]>(
    new Array(TOTAL_FRAMES).fill(null)
  );
  const lastDrawnFrameRef = useRef<number>(-1);
  const rafIdRef = useRef<number | null>(null);
  const autoPlayRafRef = useRef<number | null>(null);

  // Draw a specific frame to canvas with aspect-ratio cover & Retina support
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
        // Search outwards for nearest loaded frame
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

    // object-fit: cover math
    const canvasRatio = width / height;
    const imageRatio = imageWidth / imageHeight;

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
            setLoadedCount((prev) => prev + 1);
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
      // 1. Immediately preload the first frame so it appears on screen without delay
      await loadSingleFrame(0);
      updateCanvasSize();
      renderFrame(0);

      // 2. Preload the first batch of frames (1-20) for instant scrolling responsiveness
      const initialBatch = [];
      for (let i = 1; i <= 20 && i < TOTAL_FRAMES; i++) {
        initialBatch.push(loadSingleFrame(i));
      }
      await Promise.all(initialBatch);

      // 3. Preload remaining frames in smooth, prioritized background batches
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

  // Handle Window Resize
  useEffect(() => {
    updateCanvasSize();
    window.addEventListener("resize", updateCanvasSize, { passive: true });
    return () => window.removeEventListener("resize", updateCanvasSize);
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
        setScrollProgress(progress);
        setCurrentFrame(targetFrame);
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

  // Auto-play feature: smooth automatic scrolling down through the hero animation
  const toggleAutoPlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      if (autoPlayRafRef.current) cancelAnimationFrame(autoPlayRafRef.current);
    } else {
      setIsPlaying(true);
      const startAutoPlay = () => {
        if (!containerRef.current) return;
        const rect = containerRef.current.getBoundingClientRect();
        const scrollableDistance = rect.height - window.innerHeight;
        const currentProg = Math.min(
          Math.max(-rect.top / scrollableDistance, 0),
          1
        );

        if (currentProg >= 0.98) {
          setIsPlaying(false);
          return;
        }

        window.scrollBy({ top: 7, behavior: "auto" });
        autoPlayRafRef.current = requestAnimationFrame(startAutoPlay);
      };
      autoPlayRafRef.current = requestAnimationFrame(startAutoPlay);
    }
  };

  // Stop auto-play if user manually touches or wheels
  useEffect(() => {
    const stopOnUserAction = () => {
      if (isPlaying) {
        setIsPlaying(false);
        if (autoPlayRafRef.current) cancelAnimationFrame(autoPlayRafRef.current);
      }
    };
    window.addEventListener("wheel", stopOnUserAction, { passive: true });
    window.addEventListener("touchstart", stopOnUserAction, { passive: true });
    return () => {
      window.removeEventListener("wheel", stopOnUserAction);
      window.removeEventListener("touchstart", stopOnUserAction);
    };
  }, [isPlaying]);

  // Smooth scroll past the animation container to the main content
  const skipToContent = () => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const targetTop = window.scrollY + rect.bottom - 60;
    window.scrollTo({ top: targetTop, behavior: "smooth" });
  };

  // Determine opacity and transforms for the 3 visual narrative stages
  // Stage 1: Initial Hero Brand & Value Proposition (0% to 22%)
  const stage1Opacity = Math.max(
    0,
    Math.min(1, 1 - (scrollProgress - 0.14) / 0.1)
  );
  const stage1PointerEvents =
    stage1Opacity > 0.05 ? "pointer-events-auto" : "pointer-events-none";

  // Stage 2: Precision Formulation & Chemical Bonding (26% to 58%)
  let stage2Opacity = 0;
  if (scrollProgress >= 0.22 && scrollProgress <= 0.62) {
    if (scrollProgress < 0.32) {
      stage2Opacity = (scrollProgress - 0.22) / 0.1;
    } else if (scrollProgress > 0.52) {
      stage2Opacity = 1 - (scrollProgress - 0.52) / 0.1;
    } else {
      stage2Opacity = 1;
    }
  }
  const stage2PointerEvents =
    stage2Opacity > 0.05 ? "pointer-events-auto" : "pointer-events-none";

  // Stage 3: Concrete Monument & Skyline Construction (65% to 96%)
  let stage3Opacity = 0;
  if (scrollProgress >= 0.62) {
    if (scrollProgress < 0.72) {
      stage3Opacity = (scrollProgress - 0.62) / 0.1;
    } else if (scrollProgress > 0.92) {
      stage3Opacity = Math.max(0, 1 - (scrollProgress - 0.92) / 0.08);
    } else {
      stage3Opacity = 1;
    }
  }
  const stage3PointerEvents =
    stage3Opacity > 0.05 ? "pointer-events-auto" : "pointer-events-none";

  return (
    <section
      ref={containerRef}
      className="relative h-[360vh] sm:h-[400vh] bg-[#071322] select-none"
      id="hero-scroll-container"
    >
      {/* Sticky Fullscreen Canvas Viewport */}
      <div className="sticky top-0 h-screen w-full overflow-hidden flex items-center justify-center">
        {/* HTML5 Canvas for High-Performance 120-Frame Video Scrubbing */}
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full object-cover"
        />

        {/* Ambient Overlays to Ensure Text Readability & Contrast */}
        <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/55 to-black/35 pointer-events-none" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/40 pointer-events-none" />

        {/* Subtle Architectural Grid Pattern */}
        <div className="absolute inset-0 opacity-[0.04] pointer-events-none bg-[radial-gradient(#0875C9_1px,transparent_1px)] [background-size:24px_24px]" />

        {/* ========================================================
            STAGE 1 OVERLAY (0% - 22% Scroll Progress)
            Brand Intro, Headlines, Core CTAs & Trust Badges
           ======================================================== */}
        <div
          style={{
            opacity: stage1Opacity,
            transform: `translateY(${-scrollProgress * 60}px)`,
          }}
          className={`container-custom relative z-10 w-full transition-opacity duration-200 ${stage1PointerEvents}`}
        >
          <div className="max-w-4xl space-y-5 lg:space-y-6 pt-12 sm:pt-6">
            {/* Small Location / Industry Tag */}
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-[#38BDF8] text-xs font-bold tracking-wide shadow-sm">
              <span className="w-2 h-2 rounded-full bg-[#38BDF8] animate-ping" />
              <span>CONSTRUCTION CHEMICALS MANUFACTURING • NAIROBI, KENYA</span>
            </div>

            {/* Main Headline */}
            <div className="space-y-2">
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black text-white tracking-tight leading-[1.08] drop-shadow-md">
                SOME BONDS <br />
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#38BDF8] to-[#FFC400]">
                  ARE FOREVER.
                </span>
              </h1>
              <p className="text-base sm:text-lg lg:text-xl font-bold text-slate-200 pt-1">
                Advanced Construction Chemicals for Stronger, More Durable
                Buildings.
              </p>
            </div>

            {/* Supporting Description */}
            <p className="text-slate-300 text-xs sm:text-sm lg:text-base leading-relaxed max-w-2xl drop-shadow-sm">
              From high-performance tile adhesives to plasters &amp; flooring
              systems and reliable waterproofing systems, Matshepo Africa
              delivers quality construction solutions designed for modern
              building projects across residential, commercial, and industrial
              developments.
            </p>

            {/* Primary & Secondary Action Buttons */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5 pt-2">
              <Link
                href="/products"
                className="btn-yellow px-7 py-3.5 rounded-xl text-sm font-black flex items-center justify-center gap-2 shadow-lg text-center"
              >
                <span>EXPLORE OUR PRODUCTS</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/contact"
                className="px-6 py-3.5 rounded-xl text-sm font-bold border-2 border-white/40 text-white hover:bg-white/15 backdrop-blur-sm transition-all flex items-center justify-center gap-2 text-center"
              >
                <span>CONTACT US</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            {/* Four Trust Badges */}
            <div className="pt-4 border-t border-white/15 grid grid-cols-2 lg:grid-cols-4 gap-2.5 max-w-4xl">
              <div className="flex items-center gap-2.5 text-xs text-white/90 font-semibold bg-white/10 backdrop-blur-md p-2.5 rounded-xl border border-white/15 shadow-sm">
                <div className="w-7 h-7 rounded-lg bg-blue-500/20 text-[#38BDF8] flex items-center justify-center shrink-0">
                  <Globe className="w-4 h-4" />
                </div>
                <span className="leading-tight">International Standards</span>
              </div>
              <div className="flex items-center gap-2.5 text-xs text-white/90 font-semibold bg-white/10 backdrop-blur-md p-2.5 rounded-xl border border-white/15 shadow-sm">
                <div className="w-7 h-7 rounded-lg bg-sky-500/20 text-sky-300 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <span className="leading-tight">Exceptional Durability</span>
              </div>
              <div className="flex items-center gap-2.5 text-xs text-white/90 font-semibold bg-white/10 backdrop-blur-md p-2.5 rounded-xl border border-white/15 shadow-sm">
                <div className="w-7 h-7 rounded-lg bg-teal-500/20 text-teal-300 flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <span className="leading-tight">Sustainable Solutions</span>
              </div>
              <div className="flex items-center gap-2.5 text-xs text-white/90 font-semibold bg-white/10 backdrop-blur-md p-2.5 rounded-xl border border-white/15 shadow-sm">
                <div className="w-7 h-7 rounded-lg bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0">
                  <Award className="w-4 h-4" />
                </div>
                <span className="leading-tight">Trusted by Professionals</span>
              </div>
            </div>
          </div>
        </div>

        {/* ========================================================
            STAGE 2 OVERLAY (26% - 58% Scroll Progress)
            The Chemical Fusion: Molecular Bonding & Concrete Strength
           ======================================================== */}
        <div
          style={{
            opacity: stage2Opacity,
            transform: `translateY(${Math.max(
              0,
              (1 - stage2Opacity) * 20
            )}px)`,
          }}
          className={`absolute inset-0 z-10 flex items-center justify-start pointer-events-none transition-opacity duration-300 ${stage2PointerEvents}`}
        >
          <div className="container-custom w-full">
            <div className="max-w-xl bg-black/60 backdrop-blur-xl border border-white/15 p-6 sm:p-8 rounded-3xl shadow-2xl space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 border border-blue-400/30 text-blue-300 text-xs font-bold tracking-wide">
                <Layers className="w-3.5 h-3.5 text-blue-300" />
                <span>PRECISION FORMULATION • NAIROBI LABS</span>
              </div>

              <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-white tracking-tight leading-snug">
                From Liquid Polymer Science <br />
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-amber-300">
                  To Unbreakable Concrete.
                </span>
              </h2>

              <p className="text-slate-300 text-xs sm:text-sm leading-relaxed">
                Engineered with high-flexibility acrylics and cementitious
                matrices to withstand East Africa’s high thermal variations,
                ground movement, and continuous water pressure.
              </p>

              {/* Technical Performance Pills */}
              <div className="grid grid-cols-2 gap-2.5 pt-2">
                <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                  <div className="text-amber-400 font-extrabold text-lg sm:text-xl">
                    C2TES1
                  </div>
                  <div className="text-slate-400 text-[11px] leading-tight">
                    High-strength tile adhesive grade
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                  <div className="text-sky-400 font-extrabold text-lg sm:text-xl">
                    10 Years
                  </div>
                  <div className="text-slate-400 text-[11px] leading-tight">
                    Waterproofing warranty available
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ========================================================
            STAGE 3 OVERLAY (65% - 96% Scroll Progress)
            The Monument & Skyline: Powering Construction Across Africa
           ======================================================== */}
        <div
          style={{
            opacity: stage3Opacity,
            transform: `translateY(${Math.max(
              0,
              (1 - stage3Opacity) * 20
            )}px)`,
          }}
          className={`absolute inset-0 z-10 flex items-center justify-end pointer-events-none transition-opacity duration-300 ${stage3PointerEvents}`}
        >
          <div className="container-custom w-full flex justify-end">
            <div className="max-w-xl bg-black/65 backdrop-blur-xl border border-white/20 p-6 sm:p-8 rounded-3xl shadow-2xl space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-300 text-xs font-bold tracking-wide">
                <Building2 className="w-3.5 h-3.5 text-amber-400" />
                <span>FOUNDATION OF MODERN INFRASTRUCTURE</span>
              </div>

              <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-white tracking-tight leading-snug">
                Building Tomorrow&apos;s Africa, <br />
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-sky-300 to-white">
                  One Project at a Time.
                </span>
              </h2>

              <p className="text-slate-200 text-xs sm:text-sm leading-relaxed">
                Trusted by top contractors, architects, and structural engineers
                across commercial developments, luxury residential towers, and
                national infrastructure.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
                <Link
                  href="/products"
                  className="btn-yellow px-6 py-3 rounded-xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 text-center"
                >
                  <span>BROWSE OUR CATALOG</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/contact"
                  className="px-5 py-3 rounded-xl text-xs sm:text-sm font-bold border border-white/40 text-white hover:bg-white/20 transition-all flex items-center justify-center gap-2 text-center"
                >
                  <span>REQUEST QUOTE</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* ========================================================
            HUD CONTROLS & SCROLL INDICATOR
            Frame scrubber, Play/Pause button, Skip to Content
           ======================================================== */}
        <div className="absolute bottom-6 left-0 right-0 z-20 pointer-events-none">
          <div className="container-custom flex items-center justify-between">
            {/* Scroll Indicator Prompt (visible mostly at stage 1) */}
            <div
              style={{
                opacity: Math.max(0, 1 - scrollProgress * 3.5),
              }}
              className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/15 backdrop-blur-md border border-white/20 text-white text-xs font-bold shadow-lg transition-opacity pointer-events-auto"
            >
              <span className="w-2 h-2 rounded-full bg-[#FFC400] animate-pulse" />
              <span>SCROLL TO EXPLORE (120 FRAMES)</span>
              <ChevronDown className="w-4 h-4 animate-bounce text-[#FFC400]" />
            </div>

            {/* Frame Counter & Interactive Controls HUD */}
            <div className="ml-auto flex items-center gap-2.5 pointer-events-auto">
              {/* Play / Pause Toggle Button */}
              <button
                onClick={toggleAutoPlay}
                type="button"
                aria-label={isPlaying ? "Pause animation" : "Auto play animation"}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/20 text-white text-xs font-bold transition-all shadow-md cursor-pointer"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5 text-amber-400" />
                    <span className="hidden sm:inline">PAUSE</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 text-sky-400 fill-sky-400" />
                    <span className="hidden sm:inline">AUTO PLAY</span>
                  </>
                )}
              </button>

              {/* Frame Counter Pill */}
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-white/80 text-xs font-mono font-medium shadow-md">
                <span className="text-white font-bold">
                  {String(currentFrame + 1).padStart(3, "0")}
                </span>
                <span className="text-slate-500">/</span>
                <span>{TOTAL_FRAMES}</span>
                <span className="text-slate-400 text-[10px] hidden sm:inline">
                  ({Math.round(scrollProgress * 100)}%)
                </span>
              </div>

              {/* Skip to Content Button */}
              <button
                onClick={skipToContent}
                type="button"
                className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/20 text-white text-xs font-semibold transition-all shadow-md cursor-pointer"
              >
                Skip ↓
              </button>
            </div>
          </div>

          {/* Micro Progress Bar along the very bottom */}
          <div className="w-full h-1 bg-white/10 mt-3 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#0875C9] via-[#38BDF8] to-[#FFC400] transition-all duration-75"
              style={{ width: `${Math.round(scrollProgress * 100)}%` }}
            />
          </div>
        </div>
      </div>
    </section>
  );
};
