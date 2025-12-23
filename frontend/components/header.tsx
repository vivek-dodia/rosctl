"use client"

import { Settings2, LogOut, Bell, Moon, Sun } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { useTheme } from "next-themes"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/auth-context"

export function Header() {
  const { theme, setTheme } = useTheme()
  const { user, logout } = useAuth()
  const router = useRouter()

  const userInitial = user?.username?.charAt(0).toUpperCase() || "?"
  const displayName = user?.username || "User"
  const roleLabel = user?.role === "superuser" ? "Superuser" : user?.role === "admin" ? "Admin" : "Viewer"

  return (
    <header className="absolute top-0 left-0 right-0 z-50 flex items-center justify-between px-4 py-2.5 bg-background">
      <Link href="/dashboard" className="text-xl font-bold text-foreground tracking-tight hover:text-foreground transition-colors">
        rosctl
      </Link>

      <div className="flex items-center gap-1">
        {/* Notifications */}
        <button className="relative p-1.5 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-md transition-colors">
          <Bell className="h-4 w-4" />
          <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 bg-[#EF4444] rounded-full" />
        </button>

        {/* Theme Toggle */}
        <button
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-md transition-colors"
        >
          <Sun className="h-4 w-4 hidden dark:block" />
          <Moon className="h-4 w-4 block dark:hidden" />
        </button>

        {/* User Menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex items-center gap-1.5 px-2 py-1 ml-1 bg-secondary hover:bg-accent rounded-md transition-colors">
              <div className="h-6 w-6 rounded-full bg-foreground flex items-center justify-center">
                <span className="text-[10px] font-bold text-background">{userInitial}</span>
              </div>
              <div className="flex flex-col items-start">
                <span className="text-sm text-foreground leading-tight">{displayName}</span>
                <span className="text-[10px] text-muted-foreground leading-tight">{roleLabel}</span>
              </div>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            <DropdownMenuItem onClick={() => router.push("/settings")} className="cursor-pointer text-sm">
              <Settings2 className="mr-2 h-3.5 w-3.5" />
              <span>Settings</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={logout} className="cursor-pointer text-sm">
              <LogOut className="mr-2 h-3.5 w-3.5" />
              <span>Logout</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
