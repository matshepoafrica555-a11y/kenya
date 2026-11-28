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
} from "lucide-react";

const TOTAL_FRAMES = 120;
const FRAME_PATH = (index: number) =>
  `/hero-frames/frame_${String(index).padStart(3, "0")}.webp`;

export const Hero: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const contentSectionRef = useRef<HTMLDivElement>(null);

  // Animation & Frame tracking
  const [currentFrame, setCurrentFrame] = useState(0);
  const [scrollProgress, setScrollProgress] = useState(0);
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

    // object-fit: cover math to ensure full coverage without stretching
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

  // Auto-play feature: smooth automatic scrolling through the video animation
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

        if (currentProg >= 0.99) {
          setIsPlaying(false);
          return;
        }

        window.scrollBy({ top: 6, behavior: "auto" });
        autoPlayRafRef.current = requestAnimationFrame(startAutoPlay);
      };
      autoPlayRafRef.current = requestAnimationFrame(startAutoPlay);
    }
  };

  // Stop auto-play if user manually touches or scrolls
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

  // Smooth scroll past the animation container directly to the content section below
  const skipToContent = () => {
    if (contentSectionRef.current) {
      contentSectionRef.current.scrollIntoView({ behavior: "smooth" });
    } else if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const targetTop = window.scrollY + rect.bottom;
      window.scrollTo({ top: targetTop, behavior: "smooth" });
    }
  };

  return (
    <>
      {/* ========================================================
          1. PURE SCROLLING ANIMATION VIEWPORT (120 FRAMES)
          Zero text overlays - Pure, high-quality cinematic visuals!
         ======================================================== */}
      <section
        ref={containerRef}
        className="relative h-[260vh] sm:h-[300vh] bg-black select-none"
        id="hero-animation-section"
      >
        {/* Sticky Fullscreen Canvas Viewport */}
        <div className="sticky top-0 h-screen w-full overflow-hidden flex items-center justify-center">
          {/* HTML5 Canvas for Full-Resolution 120-Frame Video Scrubbing */}
          <canvas
            ref={canvasRef}
            className="absolute inset-0 w-full h-full object-cover"
          />

          {/* Minimal, Subtle Top/Bottom Edge Vignette for Smooth Transition */}
          <div className="absolute top-0 inset-x-0 h-24 bg-gradient-to-b from-black/50 to-transparent pointer-events-none" />
          <div className="absolute bottom-0 inset-x-0 h-28 bg-gradient-to-t from-black/60 to-transparent pointer-events-none" />

          {/* Minimal, Unobtrusive Controls & Scrubber HUD */}
          <div className="absolute bottom-6 inset-x-0 z-20 pointer-events-none">
            <div className="container-custom flex items-center justify-between">
              {/* Subtle Scroll Prompt (fades out as user scrolls) */}
              <div
                style={{
                  opacity: Math.max(0, 1 - scrollProgress * 3),
                }}
                className="flex items-center gap-2 px-4 py-2 rounded-full bg-black/50 backdrop-blur-md border border-white/15 text-white text-xs font-semibold shadow-lg transition-opacity pointer-events-auto"
              >
                <span className="w-2 h-2 rounded-full bg-[#FFC400] animate-pulse" />
                <span>SCROLL TO EXPLORE</span>
                <ChevronDown className="w-4 h-4 animate-bounce text-[#FFC400]" />
              </div>

              {/* Controls: Auto Play, Frame Counter, Skip to Content */}
              <div className="ml-auto flex items-center gap-2 pointer-events-auto">
                {/* Auto Play Button */}
                <button
                  onClick={toggleAutoPlay}
                  type="button"
                  aria-label={
                    isPlaying ? "Pause animation" : "Auto play animation"
                  }
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-md border border-white/20 text-white text-xs font-bold transition-all shadow-md cursor-pointer"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5 text-amber-400" />
                      <span className="hidden sm:inline">PAUSE</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 text-sky-400 fill-sky-400" />
                      <span className="hidden sm:inline">PLAY</span>
                    </>
                  )}
                </button>

                {/* Frame Counter Badge */}
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-white/80 text-xs font-mono font-medium shadow-md">
                  <span className="text-white font-bold">
                    {String(currentFrame + 1).padStart(3, "0")}
                  </span>
                  <span className="text-slate-500">/</span>
                  <span>{TOTAL_FRAMES}</span>
                </div>

                {/* Skip to Content Button */}
                <button
                  onClick={skipToContent}
                  type="button"
                  className="px-3.5 py-1.5 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-md border border-white/20 text-white text-xs font-semibold transition-all shadow-md cursor-pointer flex items-center gap-1"
                >
                  <span>Skip</span>
                  <ChevronDown className="w-3.5 h-3.5" />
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

      {/* ========================================================
          2. HERO CONTENT SECTION (SHOWS DIRECTLY AFTER ANIMATION)
          Headline, Value Proposition, Action CTAs & Trust Badges
         ======================================================== */}
      <section
        ref={contentSectionRef}
        id="hero-content"
        className="relative bg-gradient-to-b from-white via-[#F5F8FC] to-[#EEF4FB] pt-14 pb-16 lg:pt-20 lg:pb-24 overflow-hidden border-b border-slate-200/60"
      >
        {/* Architectural Grid Background Pattern */}
        <div className="absolute inset-0 opacity-[0.03] pointer-events-none bg-[radial-gradient(#0875C9_1px,transparent_1px)] [background-size:24px_24px]" />

        <div className="container-custom relative z-10">
          <div className="max-w-4xl space-y-6">
            {/* Location / Industry Tag */}
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-50 border border-blue-200/60 text-[#0875C9] text-xs font-bold tracking-wide">
              <span className="w-2 h-2 rounded-full bg-[#0875C9] animate-ping" />
              <span>CONSTRUCTION CHEMICALS MANUFACTURING • NAIROBI, KENYA</span>
            </div>

            {/* Main Headline */}
            <div className="space-y-2">
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black text-[#073B69] tracking-tight leading-[1.08]">
                SOME BONDS <br />
                <span className="text-[#0875C9]">ARE FOREVER.</span>
              </h1>
              <p className="text-lg sm:text-xl font-bold text-[#172333] pt-1">
                Advanced Construction Chemicals for Stronger, More Durable
                Buildings.
              </p>
            </div>

            {/* Supporting Description */}
            <p className="text-slate-600 text-sm sm:text-base leading-relaxed max-w-2xl">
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
                className="btn-yellow px-7 py-3.5 rounded-xl text-sm font-black flex items-center justify-center gap-2 shadow-sm text-center"
              >
                <span>EXPLORE OUR PRODUCTS</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/contact"
                className="px-6 py-3.5 rounded-xl text-sm font-bold border-2 border-[#0875C9] text-[#0875C9] hover:bg-blue-50/60 transition-colors flex items-center justify-center gap-2 text-center"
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
