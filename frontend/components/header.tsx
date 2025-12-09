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

export function Header() {
  const { theme, setTheme } = useTheme()

  return (
    <header className="absolute top-0 left-0 right-0 z-50 flex items-center justify-between px-4 py-2.5 bg-card/90 backdrop-blur-xl border-b border-border">
      <Link href="/" className="text-lg font-bold text-foreground tracking-tight hover:text-[#00B4E6] transition-colors">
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
              <div className="h-6 w-6 rounded-full bg-gradient-to-br from-[#00B4E6] to-[#0066CC] flex items-center justify-center">
                <span className="text-[10px] font-bold text-white">A</span>
              </div>
              <span className="text-sm text-foreground">Admin</span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            <DropdownMenuItem className="cursor-pointer text-sm">
              <Settings2 className="mr-2 h-3.5 w-3.5" />
              <span>Settings</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="cursor-pointer text-sm">
              <LogOut className="mr-2 h-3.5 w-3.5" />
              <span>Logout</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
