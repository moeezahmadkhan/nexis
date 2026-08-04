import { useState } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { useToast } from "@/hooks/use-toast"
import { BRAND } from "@/config/brand"
import { 
  Users, 
  Search, 
  Filter, 
  UserPlus, 
  Edit, 
  MoreHorizontal,
  Mail,
  Calendar,
  Shield,
  UserCheck,
  UserX,
  Send
} from "lucide-react"

// Mock users data (expanded from AuthContext)
const mockUsers = [
  {
    id: "1",
    name: "Admin User", 
    email: "admin@nexis.com",
    role: "admin",
    joinedAt: "2024-01-01",
    lastActive: "2024-01-25",
    status: "active",
    company: BRAND.name,
    deals: 0
  },
  {
    id: "2",
    name: "Sarah Chen",
    email: "sarah@techflow.com", 
    role: "founder",
    company: "TechFlow Solutions",
    joinedAt: "2024-01-15",
    lastActive: "2024-01-24",
    status: "active",
    deals: 2
  },
  {
    id: "3",
    name: "John Smith",
    email: "john@angelinvest.com",
    role: "angel",
    company: "Angel Invest Group",
    joinedAt: "2024-01-10",
    lastActive: "2024-01-23",
    status: "active",
    deals: 0
  },
  {
    id: "4",
    name: "Maria Garcia",
    email: "maria@vcfund.com",
    role: "vc",
    company: "Innovation VC",
    joinedAt: "2024-01-08",
    lastActive: "2024-01-22",
    status: "active",
    deals: 0
  },
  {
    id: "5",
    name: "David Wilson",
    email: "david@startup.io",
    role: "cofounder",
    company: "GreenTech Innovations",
    joinedAt: "2024-01-12",
    lastActive: "2024-01-20",
    status: "pending",
    deals: 2
  },
  {
    id: "6",
    name: "Lisa Park",
    email: "lisa@healthtech.com",
    role: "founder",
    company: "HealthTech Pro",
    joinedAt: "2024-01-08",
    lastActive: "2024-01-21",
    status: "active",
    deals: 1
  },
  {
    id: "7",
    name: "Michael Brown",
    email: "mike@accelerator.co",
    role: "accelerator",
    company: "TechAccel Partners",
    joinedAt: "2024-01-05",
    lastActive: "2024-01-19",
    status: "inactive",
    deals: 0
  },
  {
    id: "8",
    name: "Emma Davis",
    email: "emma@advisor.net",
    role: "advisor",
    company: "",
    joinedAt: "2024-01-14",
    lastActive: "2024-01-25",
    status: "active",
    deals: 0
  }
]

const UserManagement = () => {
  const [searchTerm, setSearchTerm] = useState("")
  const [roleFilter, setRoleFilter] = useState("all")
  const [statusFilter, setStatusFilter] = useState("all")
  const [isInviteDialogOpen, setIsInviteDialogOpen] = useState(false)
  const [inviteEmail, setInviteEmail] = useState("")
  const [inviteRole, setInviteRole] = useState("founder")
  const { toast } = useToast()

  const filteredUsers = mockUsers.filter(user => {
    const matchesSearch = user.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         user.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         (user.company && user.company.toLowerCase().includes(searchTerm.toLowerCase()))
    const matchesRole = roleFilter === "all" || user.role === roleFilter
    const matchesStatus = statusFilter === "all" || user.status === statusFilter
    return matchesSearch && matchesRole && matchesStatus
  })

  const getStatusColor = (status: string) => {
    switch (status) {
      case "active":
        return "bg-green-100 text-green-800 border-green-200"
      case "pending":
        return "bg-yellow-100 text-yellow-800 border-yellow-200"
      case "inactive":
        return "bg-gray-100 text-gray-800 border-gray-200"
      default:
        return "bg-gray-100 text-gray-800 border-gray-200"
    }
  }

  const getRoleColor = (role: string) => {
    switch (role) {
      case "admin":
        return "bg-red-100 text-red-800 border-red-200"
      case "founder":
      case "cofounder":
        return "bg-blue-100 text-blue-800 border-blue-200"
      case "angel":
      case "vc":
      case "institutional":
        return "bg-green-100 text-green-800 border-green-200"
      case "advisor":
        return "bg-purple-100 text-purple-800 border-purple-200"
      default:
        return "bg-gray-100 text-gray-800 border-gray-200"
    }
  }

  const formatRoleDisplay = (role: string) => {
    const roleMap: { [key: string]: string } = {
      "founder": "Founder",
      "cofounder": "Co-founder",
      "angel": "Angel Investor",
      "syndicate": "Syndicate Lead",
      "institutional": "Institutional",
      "vc": "VC Fund",
      "fundraising-partner": "Fundraising Partner",
      "accelerator": "Accelerator",
      "venture-studio": "Venture Studio",
      "advisor": "Advisor",
      "admin": "Admin"
    }
    return roleMap[role] || role
  }

  const handleInviteUser = () => {
    if (!inviteEmail) return
    
    toast({
      title: "Invitation Sent",
      description: `Invitation sent to ${inviteEmail} as ${formatRoleDisplay(inviteRole)}`,
      duration: 3000,
    })
    
    setInviteEmail("")
    setInviteRole("founder")
    setIsInviteDialogOpen(false)
  }

  const roles = ["founder", "cofounder", "angel", "vc", "institutional", "accelerator", "advisor"]
  const roleStats = roles.map(role => ({
    role,
    count: mockUsers.filter(user => user.role === role).length
  }))

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">User Management</h1>
          <p className="text-muted-foreground mt-1">
            Manage users, roles, and permissions across the platform
          </p>
        </div>
        <Dialog open={isInviteDialogOpen} onOpenChange={setIsInviteDialogOpen}>
          <DialogTrigger asChild>
            <Button>
              <UserPlus className="mr-2 h-4 w-4" />
              Invite User
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Invite New User</DialogTitle>
              <DialogDescription>
                Send an invitation to join the platform
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email Address</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="user@company.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="role">Role</Label>
                <Select value={inviteRole} onValueChange={setInviteRole}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="founder">Founder</SelectItem>
                    <SelectItem value="cofounder">Co-founder</SelectItem>
                    <SelectItem value="angel">Angel Investor</SelectItem>
                    <SelectItem value="vc">VC Fund</SelectItem>
                    <SelectItem value="institutional">Institutional Investor</SelectItem>
                    <SelectItem value="accelerator">Accelerator</SelectItem>
                    <SelectItem value="advisor">Advisor</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button onClick={handleInviteUser} className="w-full">
                <Send className="mr-2 h-4 w-4" />
                Send Invitation
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Users</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{mockUsers.length}</div>
            <p className="text-xs text-muted-foreground">
              +3 this month
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Users</CardTitle>
            <UserCheck className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {mockUsers.filter(user => user.status === "active").length}
            </div>
            <p className="text-xs text-muted-foreground">
              87% of total
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending</CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {mockUsers.filter(user => user.status === "pending").length}
            </div>
            <p className="text-xs text-muted-foreground">
              Awaiting verification
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Founders</CardTitle>
            <Shield className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {mockUsers.filter(user => user.role === "founder" || user.role === "cofounder").length}
            </div>
            <p className="text-xs text-muted-foreground">
              Active startups
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row gap-4 items-center">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
              <Input
                placeholder="Search users..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger className="w-[160px]">
                <SelectValue placeholder="Filter by role" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Roles</SelectItem>
                <SelectItem value="founder">Founders</SelectItem>
                <SelectItem value="angel">Angel Investors</SelectItem>
                <SelectItem value="vc">VC Funds</SelectItem>
                <SelectItem value="advisor">Advisors</SelectItem>
                <SelectItem value="admin">Admins</SelectItem>
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[160px]">
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline">
              <Filter className="mr-2 h-4 w-4" />
              Export
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Users Table */}
      <Card>
        <CardHeader>
          <CardTitle>
            {filteredUsers.length} Users
          </CardTitle>
          <CardDescription>
            Manage user accounts and permissions
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Company</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Deals</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead>Last Active</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredUsers.map((user) => (
                <TableRow key={user.id} className="hover:bg-muted/50">
                  <TableCell>
                    <div>
                      <div className="font-medium">{user.name}</div>
                      <div className="text-sm text-muted-foreground">{user.email}</div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge className={getRoleColor(user.role)}>
                      {formatRoleDisplay(user.role)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <span className="text-sm">{user.company || "—"}</span>
                  </TableCell>
                  <TableCell>
                    <Badge className={getStatusColor(user.status)}>
                      {user.status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <span className="font-medium">{user.deals}</span>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {new Date(user.joinedAt).toLocaleDateString()}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {new Date(user.lastActive).toLocaleDateString()}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end space-x-2">
                      <Button variant="ghost" size="sm">
                        <Mail className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="sm">
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="sm">
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}

export default UserManagement