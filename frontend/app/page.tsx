"use client"

import Link from "next/link"
import Image from "next/image"

export default function LandingPage() {
  return (
    <div className="relative min-h-screen w-full bg-black text-white overflow-hidden">
      {/* Animated grain texture overlay */}
      {/* SVG filters for grain effects */}
      <svg className="hidden">
        <defs>
          <filter id="textGrain">
            <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="3" result="noise" />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="2" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
      </svg>
      <style jsx global>{`
        @keyframes grain {
          0%, 100% { opacity: 0.08; }
          50% { opacity: 0.06; }
        }
        @keyframes textGrain {
          0%, 100% { filter: url(#textGrain) brightness(1); }
          25% { filter: url(#textGrain) brightness(1.02); }
          50% { filter: url(#textGrain) brightness(0.98); }
          75% { filter: url(#textGrain) brightness(1.01); }
        }
        .grainy-text {
          animation: textGrain 0.75s steps(4) infinite;
        }
      `}</style>
      <div
        className="pointer-events-none fixed inset-0 z-50"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 512 512' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)'/%3E%3C/svg%3E")`,
          animation: "grain 3s ease-in-out infinite",
        }}
      />

      {/* Main content */}
      <div className="relative z-10 flex flex-col min-h-screen">

        {/* Main content area */}
        <main className="flex-1 flex flex-col items-center justify-center px-8 py-12">
          {/* Logo/Brand with grain effect */}
          <div className="mb-8 relative">
            <h1 className="grainy-text text-6xl md:text-8xl font-bold tracking-tighter text-white">
              rosctl
            </h1>
          </div>

          {/* 3D RouterBoard Image */}
          <div className="relative w-full max-w-2xl mb-8">
            <Image
              src="/images/routerboard-3d.jpeg"
              alt="RouterBoard 3D Model"
              width={800}
              height={500}
              className="w-full h-auto"
              priority
            />
          </div>

          {/* Tagline */}
          <div className="text-center mt-4 mb-12">
            <p className="grainy-text text-2xl md:text-4xl font-bold tracking-tighter text-white">
              One dashboard. Every RouterBoard.
            </p>
          </div>

          {/* Technical specs */}
          <div className="flex flex-col items-center gap-2 mb-12 font-mono text-sm text-neutral-500">
            <div className="flex items-center gap-4">
              <span>SYSTEM TYPE: FLEET CONTROLLER</span>
              <span className="text-neutral-700">|</span>
              <span>STATUS: OPERATIONAL</span>
            </div>
            <div className="flex items-center gap-4">
              <span>MODES: DIRECT</span>
              <span className="text-neutral-700">/</span>
              <span>MQTT</span>
              <span className="text-neutral-700">/</span>
              <span>CONTAINER</span>
            </div>
          </div>

          {/* CTA Button */}
          <Link
            href="/login"
            className="group relative px-8 py-4 border border-neutral-700 hover:border-neutral-500 transition-colors duration-300"
          >
            <span className="font-mono text-sm tracking-widest text-neutral-300 group-hover:text-white transition-colors">
              ENTER SYSTEM
            </span>
          </Link>
        </main>

      </div>
    </div>
  )
}
