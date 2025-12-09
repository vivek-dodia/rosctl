export function MikroTikLogo({ className }: { className?: string }) {
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect width="32" height="32" rx="6" fill="#2D3540" />
        <path d="M8 8h4v16H8V8zm6 0h4v16h-4V8zm6 0h4v16h-4V8z" fill="#00B4E6" />
      </svg>
      <span className="text-xl font-bold text-white tracking-tight">RouterOS Controller</span>
    </div>
  )
}
