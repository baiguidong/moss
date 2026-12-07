'use client'

import { useEffect, useState, type ComponentType } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Users,
  Laptop,
  Settings,
  Puzzle,
  LogOut,
  ChevronsUpDown,
  Info,
  Moon,
  Sun,
} from 'lucide-react'

import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { getHealth } from '@/lib/api/sessions'
import { useAppearance } from '@/lib/hooks/use-appearance'
import { useAuth } from '@/lib/hooks/use-auth'
import { hasAnyScope, hasScope } from '@/lib/api/client'

type NavItem = {
  title: string
  url: string
  icon: ComponentType<{ className?: string }>
  requiredScope?: string
  requiredAnyScopes?: string[]
}

const roleLabels: Record<string, string> = {
  admin: '管理员',
  dept_admin: '部门管理员',
  user: '普通用户',
}

const menuItems: NavItem[] = [
  {
    title: '工作台',
    url: '/',
    icon: LayoutDashboard,
  },
  {
    title: '用户与组织',
    url: '/users',
    icon: Users,
    requiredScope: 'admin:users',
  },
  {
    title: '工作电脑',
    url: '/computers',
    icon: Laptop,
    requiredAnyScopes: ['sessions:list', 'sessions:list:any'],
  },
]

const systemItems: NavItem[] = [
  { title: '服务端应用', url: '/server-apps', icon: Puzzle, requiredAnyScopes: ['admin:settings', 'server-apps:install', 'server-apps:publish', 'server-apps:configure', 'server-apps:audit'] },
  {
    title: '技能与专家',
    url: '/managed-resources',
    icon: Puzzle,
    requiredScope: 'admin:settings',
  },
  {
    title: '系统设置',
    url: '/settings',
    icon: Settings,
    requiredScope: 'admin:settings',
  },
]

function ServerAbout() {
  const [version, setVersion] = useState('正在读取…')
  useEffect(() => {
    let active = true
    getHealth().then(health => {
      if (active) setVersion(health.version || '服务端未提供版本')
    }).catch(() => {
      if (active) setVersion('读取失败，请重新打开重试')
    })
    return () => { active = false }
  }, [])
  return (
    <DialogHeader>
      <DialogTitle>关于 Moss Server</DialogTitle>
      <DialogDescription role="status">服务端版本　{version}</DialogDescription>
    </DialogHeader>
  )
}

export function AppSidebar() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { user, scopes, logout } = useAuth()

  const [aboutOpen, setAboutOpen] = useState(false)
  const { mode, setMode } = useAppearance()

  const visibleMenuItems = menuItems.filter((item) => {
    if ('requiredScope' in item && item.requiredScope) {
      return hasScope(scopes, item.requiredScope)
    }
    if ('requiredAnyScopes' in item && item.requiredAnyScopes) {
      return hasAnyScope(scopes, item.requiredAnyScopes)
    }
    return true
  })

  const visibleSystemItems = systemItems.filter((item) => {
    if ('requiredScope' in item && item.requiredScope) {
      return hasScope(scopes, item.requiredScope)
    }
    if ('requiredAnyScopes' in item && item.requiredAnyScopes) {
      return hasAnyScope(scopes, item.requiredAnyScopes)
    }
    return true
  })

  const handleLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <aside className="flex h-full w-14 shrink-0 flex-col md:w-56 border-r border-border/70 bg-[var(--sidebar)]">
      {/* Header */}
      <div className="flex h-14 items-center justify-center gap-3 border-b border-border/70 md:h-[68px] md:justify-start md:px-4">
        <div className="flex size-9 items-center justify-center overflow-hidden rounded-xl bg-white shadow-[0_5px_14px_rgba(52,118,80,0.18)]">
          <img src={`${import.meta.env.BASE_URL}moss-m-icon.png`} alt="moss" className="size-9" />
        </div>
        <div className="hidden min-w-0 md:block">
          <span className="block truncate text-[15px] font-semibold tracking-tight">moss</span>
          <span className="block text-[11px] text-muted-foreground">控制平面</span>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-1.5 py-3 md:px-3 md:py-5">
        <div className="mb-3 md:mb-6">
          <p className="mb-2 hidden px-3 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground/80 md:block">工作区</p>
          <ul className="space-y-0.5">
            {visibleMenuItems.map((item) => {
              const isActive =
                item.url === '/'
                  ? pathname === '/'
                  : pathname === item.url || pathname.startsWith(`${item.url}/`)
              return (
                <li key={item.title}>
                  <Link
                    to={item.url}
                    aria-label={item.title}
                    title={item.title}
                    className={`flex items-center justify-center gap-3 rounded-lg py-2.5 text-sm md:justify-start md:px-3 transition-colors ${
                      isActive
                        ? 'bg-primary/10 font-medium text-primary'
                        : 'text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                    }`}
                  >
                    <item.icon className="size-4" />
                    <span className="hidden md:inline">{item.title}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>

        <div>
          <p className="mb-2 hidden px-3 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground/80 md:block">管理</p>
          <ul className="space-y-0.5">
            {visibleSystemItems.map((item) => {
              const isActive =
                item.url === '/settings'
                  ? pathname === item.url
                  : pathname === item.url || pathname.startsWith(`${item.url}/`)
              return (
                <li key={item.title}>
                  <Link
                    to={item.url}
                    aria-label={item.title}
                    title={item.title}
                    className={`flex items-center justify-center gap-3 rounded-lg py-2.5 text-sm md:justify-start md:px-3 transition-colors ${
                      isActive
                        ? 'bg-primary/10 text-primary font-medium'
                        : 'text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                    }`}
                  >
                    <item.icon className="size-4" />
                    <span className="hidden md:inline">{item.title}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      </nav>

      {/* Footer */}
      <div className="border-t border-border/70 p-1.5 md:p-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="个人中心" title="个人中心"
              className="flex w-full items-center justify-center gap-2 rounded-lg py-1.5 text-left hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring md:px-2">
              <Avatar className="size-8 shrink-0">
                <AvatarFallback className="bg-primary/10 text-xs text-primary">{user?.name?.slice(0, 1)}</AvatarFallback>
              </Avatar>
              <span className="hidden min-w-0 flex-1 md:block">
                <span className="block truncate text-sm font-medium">{user?.name}</span>
                <span className="block text-xs text-muted-foreground">个人中心</span>
              </span>
              <ChevronsUpDown className="hidden size-4 text-muted-foreground md:block" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" sideOffset={8} className="w-52" aria-label="个人中心">
            <DropdownMenuLabel className="truncate">{user?.name} · {user && roleLabels[user.role]}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">外观</DropdownMenuLabel>
            <DropdownMenuRadioGroup aria-label="外观" value={mode} onValueChange={value => {
              if (value === 'light' || value === 'dark') setMode(value)
            }}>
              <DropdownMenuRadioItem value="light"><Sun className="size-4" />浅色</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="dark"><Moon className="size-4" />深色</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setAboutOpen(true)}><Info />关于</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void handleLogout()}><LogOut />退出登录</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Dialog open={aboutOpen} onOpenChange={setAboutOpen}>
          <DialogContent className="sm:max-w-sm"><ServerAbout /></DialogContent>
        </Dialog>
      </div>
    </aside>
  )
}
