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
        .gradient-text {
          background: linear-gradient(180deg, rgba(255,255,255,1) 0%, rgba(255,255,255,0.7) 100%);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          background-clip: text;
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
            <h1 className="gradient-text text-6xl md:text-8xl font-bold tracking-tighter">
              rosctl
            </h1>
          </div>

          {/* 3D RouterBoard Image */}
          <div className="relative w-full max-w-4xl mb-8">
            <div className="relative">
              <Image
                src="/images/routerboard-3d.jpeg"
                alt="RouterBoard 3D Model"
                width={800}
                height={500}
                className="w-full h-auto"
                priority
              />
              {/* Edge blend gradients */}
              <div className="absolute inset-0 pointer-events-none" style={{
                boxShadow: 'inset 0 0 60px 40px black'
              }} />
            </div>
          </div>

          {/* Tagline */}
          <div className="text-center mt-4 mb-12">
            <p className="gradient-text text-2xl md:text-4xl font-bold tracking-tighter">
              One dashboard. Every RouterBoard.
            </p>
          </div>

          {/* Modes */}
          <div className="flex items-center gap-4 mb-12 font-mono text-sm text-neutral-400">
            <span>MODES: DIRECT</span>
            <span className="text-neutral-600">/</span>
            <span>MQTT</span>
            <span className="text-neutral-600">/</span>
            <span>CONTAINER</span>
          </div>

          {/* CTA Buttons */}
          <div className="flex items-center gap-4">
            <Link
              href="/login"
              className="group relative px-8 py-4 border border-neutral-600 hover:border-neutral-400 transition-colors duration-300"
            >
              <span className="font-mono text-sm tracking-widest text-neutral-200 group-hover:text-white transition-colors">
                LOGIN
              </span>
            </Link>
            <Link
              href="/docs"
              className="group relative px-8 py-4 border border-neutral-600 hover:border-neutral-400 transition-colors duration-300"
            >
              <span className="font-mono text-sm tracking-widest text-neutral-200 group-hover:text-white transition-colors">
                DOCS
              </span>
            </Link>
          </div>
        </main>

      </div>
    </div>
  )
}
