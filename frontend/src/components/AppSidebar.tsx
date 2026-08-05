import { useEffect, useMemo, useState } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card"
import { useNavigate } from "react-router-dom"
import {
  FileText,
  Users,
  User,
  Globe,
  VerifiedIcon,
  LogOut,
  ChevronDown,
  ChevronRight,
  Settings, // used for Admin section
  PlusCircle,
} from "lucide-react"
import { NavLink, useLocation } from "react-router-dom"

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { cn } from "@/lib/utils"
import { BRAND } from "@/config/brand"
import { ThemeToggle } from "@/components/ThemeToggle"
import { dealService } from "@/services/dealService"
import { getUnverifiedForFounder } from "@/services/pitchDeckService"
import { useHasUnreadConnections } from "@/hooks/useHasUnreadConnections"

type NavItem =
  | { title: string; url: string; icon: any }
  | { title: string; icon: any; children: { title: string; url: string }[] }

function navForRole(roleTags: {
  isAdmin?: boolean
  isFounder?: boolean
  isInvestor?: boolean
  isConnector?: boolean
}, founderCanCreateDeal = true, hasUnverified = false): NavItem[] {
  // Highest precedence first
  if (roleTags.isAdmin) {
    return [
      {
        title: "Deals",
        icon: FileText,
        children: [
          { title: "Stats", url: "/stats" },
        ],
      },
      // {
      //   title: "Users",
      //   icon: Users,
      //   children: [{ title: "All Users", url: "/users" }],
      // },
      {
        title: "Admin",
        icon: Settings,
        children: [
          { title: "Sector Suggestions", url: "/sector-suggestions" },

          // add more admin-only pages here later
        ],
      },
    ]
  }

  if (roleTags.isInvestor) {
    return [
      {
        title: "Deals",
        icon: FileText,
        children: [
          { title: "Deals", url: "/deals" },
          { title: "Add New Deal", url: "/deals/new" },

        ],
      },
      { title: "Deals Pending Verification", url: "/unverified-decks", icon: VerifiedIcon },
      { title: "Explore", url: "/explore", icon: Globe },
      { title: "Connections", url: "/connections", icon: Users },
      { title: "Profile", url: "/profile", icon: User },

    ]
  }

  if (roleTags.isConnector && roleTags.isInvestor) {
    return [
      {
        title: "Deals",
        icon: FileText,
        children: [
          { title: "Deals", url: "/deals" },
          { title: "Add New Deal", url: "/deals/new" },

        ],
      },
      { title: "Deals Pending Verification", url: "/unverified-decks", icon: VerifiedIcon },
      { title: "Explore", url: "/explore", icon: Globe },
      { title: "Connections", url: "/connections", icon: Users },
      { title: "Profile", url: "/profile", icon: User },
    ]
  }

  if (roleTags.isConnector && !roleTags.isInvestor) {
    return [
      {
        title: "Deals",
        icon: FileText,
        children: [
          { title: "Deals", url: "/deals" },
          { title: "New Deal", url: "/deals/new" },

        ],
      },
      { title: "Deals Pending Verification", url: "/unverified-decks", icon: VerifiedIcon },
      { title: "Explore", url: "/explore", icon: Globe },
      { title: "Connections", url: "/connections", icon: Users },
      { title: "Profile", url: "/profile", icon: User },
    ]
  }

  // Default to founder
  return [
    { title: "Deals", url: "/deals", icon: FileText },
    ...(founderCanCreateDeal
      ? [{ title: "New Deal", url: "/deals/new", icon: PlusCircle }]
      : []),
    ...(hasUnverified
      ? [{ title: "Deals Pending Verification", url: "/unverified-decks", icon: VerifiedIcon }]
      : []),
    { title: "Connections", url: "/connections", icon: Users },
    { title: "Profile", url: "/profile", icon: User },
  ]
}

export function AppSidebar() {
  const { state } = useSidebar()
  const { roleTags, user, logout } = useAuth()
  const location = useLocation()
  const currentPath = location.pathname
  const navigate = useNavigate()
  const [founderCanCreateDeal, setFounderCanCreateDeal] = useState(true)
  const [hasUnverified, setHasUnverified] = useState(false)
  const { hasUnread } = useHasUnreadConnections()

  const isCollapsed = state === "collapsed"

  useEffect(() => {
    if (!roleTags.isFounder || !user?.id) {
      setFounderCanCreateDeal(true)
      setHasUnverified(false)
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const [ownedDeals, unverifiedDecks] = await Promise.all([
          dealService.getDealsByUser(user.id),
          getUnverifiedForFounder(),
        ])
        if (!cancelled) {
          setFounderCanCreateDeal(ownedDeals.length === 0 && unverifiedDecks.length === 0)
          setHasUnverified(unverifiedDecks.length > 0)
        }
      } catch {
        if (!cancelled) {
          setFounderCanCreateDeal(false)
          setHasUnverified(false)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [roleTags.isFounder, user?.id])

  // Build role-specific navigation
  const navigation = useMemo(
    () => navForRole(roleTags, founderCanCreateDeal, hasUnverified),
    [roleTags, founderCanCreateDeal, hasUnverified]
  )

  // Expand groups that exist for this role by default
  const [openGroups, setOpenGroups] = useState<string[]>([])
  useEffect(() => {
    const groupTitles = navigation.filter((n) => "children" in n).map((n) => n.title)
    // Open Deals by default; keep Users/Admin open if present
    const defaults = groupTitles.filter((t) => ["Deals", "Users", "Admin"].includes(t))
    setOpenGroups(defaults)
  }, [navigation])

  const isActive = (path: string) => currentPath === path
  const isGroupActive = (children: { url: string }[]) =>
    children.some((child) => currentPath.startsWith(child.url))

  const toggleGroup = (title: string) => {
    setOpenGroups((prev) =>
      prev.includes(title) ? prev.filter((g) => g !== title) : [...prev, title]
    )
  }

  const getNavClasses = (active: boolean) =>
    cn(
      "rounded-md transition-colors duration-150",
      !isCollapsed && "mx-2",
      active
        ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium hover:bg-sidebar-accent/90"
        : "text-sidebar-foreground hover:bg-sidebar-accent/[0.12] hover:text-sidebar-foreground",
    )

  const getFlyoutClasses = (active: boolean) =>
    [
      "block rounded-md px-2 py-1 text-sm transition-colors",
      active
        ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
        : "text-popover-foreground hover:bg-sidebar-accent/[0.12]"
    ].join(" ")

  return (
    <Sidebar className={isCollapsed ? "w-14" : "w-64"} collapsible="icon">
      <SidebarContent className="bg-sidebar-background border-r border-sidebar-border">
        {/* Logo */}
       <div
  className={cn(
    "h-14 sm:h-16 border-b border-sidebar-border flex flex-col justify-center",
    isCollapsed ? "px-1" : "px-6"
  )}
>
  {isCollapsed ? (
    // COLLAPSED: show logo mark only
    <button
      onClick={() => navigate("/")}
      className="w-8 h-8 rounded-lg flex items-center justify-center mx-auto"
      aria-label="Go to landing page"
      title={BRAND.name}
    >
      <img
        src={BRAND.logoMark}
        alt={BRAND.name}
        className="h-5 w-auto"
        loading="eager"
        decoding="async"
      />
    </button>
  ) : (
    // EXPANDED: show text only
    <>
      <button
        onClick={() => navigate("/")}
        className="brand-mark text-2xl leading-none text-foreground hover:text-accent transition-colors text-left"
        aria-label="Go to landing page"
      >
        {BRAND.name}
      </button>
      <p className="label-mono text-muted-foreground leading-tight mt-1">{BRAND.sidebarSubtitle}</p>
    </>
  )}
</div>


        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {navigation.map((item) => (
                <SidebarMenuItem key={item.title}>
                  {"children" in item ? (
                    isCollapsed ? (
                      // Collapsed: hover flyout + click goes to first child
                      <HoverCard openDelay={100} closeDelay={100}>
                        <HoverCardTrigger asChild>
                          <SidebarMenuButton
                            className={`${getNavClasses(isGroupActive(item.children))} w-full justify-between`}
                            onClick={() => navigate(item.children[0].url)}
                            title={item.title} // helps a11y
                          >
                            <div className="flex items-center">
                              <item.icon className="h-4 w-4" />
                            </div>
                          </SidebarMenuButton>
                        </HoverCardTrigger>
                        <HoverCardContent
                          align="start"
                          side="right"
                          className="p-2 w-48 bg-popover text-popover-foreground"
                        >
                          <div className="space-y-1">
                            {item.children.map((child) => (
                              <NavLink
                                key={child.title}
                                to={child.url}
                                className={getFlyoutClasses(isActive(child.url))}
                              >
                                {child.title}
                              </NavLink>
                            ))}
                          </div>
                        </HoverCardContent>
                      </HoverCard>
                    ) : (
                      // Expanded: keep your current collapsible
                      <Collapsible
                        open={openGroups.includes(item.title)}
                        onOpenChange={() => toggleGroup(item.title)}
                      >
                        <CollapsibleTrigger asChild>
                          <SidebarMenuButton
                            // Only fill the parent when the group is collapsed.
                            // While it is open the active child carries the
                            // pill, and filling both stacked them together.
                            className={`${getNavClasses(
                              isGroupActive(item.children) && !openGroups.includes(item.title),
                            )} w-full justify-between`}
                          >
                            <div className="flex items-center">
                              <item.icon className="mr-3 h-4 w-4" />
                              <span>{item.title}</span>
                            </div>
                            {openGroups.includes(item.title) ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </SidebarMenuButton>
                        </CollapsibleTrigger>

                        <CollapsibleContent>
                          <div className="ml-6 mt-1 space-y-1">
                            {item.children.map((child) => (
                              <SidebarMenuButton key={child.title} asChild>
                                <NavLink to={child.url} className={getNavClasses(isActive(child.url))}>
                                  <span className="text-sm">{child.title}</span>
                                </NavLink>
                              </SidebarMenuButton>
                            ))}
                          </div>
                        </CollapsibleContent>
                      </Collapsible>
                    )
                  ) : (
                    // leaf items unchanged
                    <SidebarMenuButton asChild>
                      <NavLink
                        to={item.url}
                        className={cn(getNavClasses(isActive(item.url)), "relative")}
                      >
                        <item.icon className="mr-3 h-4 w-4" />
                        {!isCollapsed && <span>{item.title}</span>}
                        {item.title === "Connections" && hasUnread && (
                          <span
                            aria-label="Unread messages"
                            className={cn(
                              "h-2 w-2 rounded-full bg-primary",
                              isCollapsed
                                ? "absolute top-1 right-1"
                                : "ml-auto mr-2"
                            )}
                          />
                        )}
                      </NavLink>
                    </SidebarMenuButton>
                  )}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* Theme + Logout */}
        <div
          className={cn(
            "mt-auto border-t border-sidebar-border",
            isCollapsed ? "p-2 flex flex-col items-center gap-2" : "p-6 space-y-3"
          )}
        >
          <ThemeToggle
            showLabel={!isCollapsed}
            className={cn(isCollapsed ? "w-9 justify-center px-0" : "w-full justify-start")}
          />
          <Button
            variant="ghost"
            className={cn(
              "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-primary-foreground font-medium",
              isCollapsed ? "h-8 w-8 p-0" : "w-full justify-start"
            )}
            title={isCollapsed ? "Logout" : undefined}
            aria-label="Logout"
            onClick={async () => { await logout(); navigate("/login", { replace: true }); }}
          >
            <LogOut className={cn("h-5 w-5", !isCollapsed && "mr-3")} />
            {!isCollapsed && <span>Logout</span>}
          </Button>
        </div>
      </SidebarContent>
    </Sidebar>
  )
}
