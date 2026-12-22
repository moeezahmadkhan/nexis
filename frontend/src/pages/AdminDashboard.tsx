import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { 
  Users, 
  Building2, 
  FileText, 
  TrendingUp, 
  Calendar,
  BarChart3,
  UserCheck,
  AlertTriangle,
  CheckCircle,
  Clock
} from "lucide-react"

const AdminDashboard = () => {
  // Mock KPI data
  const kpis = {
    totalStartups: 156,
    totalUsers: 423,
    dealsUploaded: 289,
    pendingVerifications: 12,
    monthlySignups: 45,
    weeklyDeals: 23,
    activeDeals: 67,
    completedDeals: 134
  }

  // Mock user distribution by role
  const usersByRole = [
    { role: "Founders", count: 125, percentage: 29.5 },
    { role: "Investors", count: 98, percentage: 23.2 },
    { role: "Partners", count: 76, percentage: 18.0 },
    { role: "Advisors", count: 89, percentage: 21.0 },
    { role: "Admins", count: 35, percentage: 8.3 }
  ]

  // Mock recent activity
  const recentActivity = [
    { id: 1, type: "user_signup", message: "New founder registered: TechFlow Solutions", time: "2 minutes ago", status: "new" },
    { id: 2, type: "deal_upload", message: "Deal uploaded: GreenTech Innovations Series A", time: "15 minutes ago", status: "active" },
    { id: 3, type: "verification", message: "User verification pending: Maria Garcia", time: "1 hour ago", status: "pending" },
    { id: 4, type: "deal_complete", message: "Deal completed: HealthTech Pro Series B", time: "3 hours ago", status: "completed" },
    { id: 5, type: "user_signup", message: "New investor registered: Innovation VC", time: "5 hours ago", status: "new" }
  ]

  const getActivityIcon = (type: string) => {
    switch (type) {
      case "user_signup":
        return <UserCheck className="h-4 w-4 text-tag-text" />
      case "deal_upload":
        return <FileText className="h-4 w-4 text-blue-600" />
      case "verification":
        return <AlertTriangle className="h-4 w-4 text-yellow-600" />
      case "deal_complete":
        return <CheckCircle className="h-4 w-4 text-tag-text" />
      default:
        return <Clock className="h-4 w-4 text-gray-600" />
    }
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "new":
        return <Badge className="bg-badge-bg text-badge-text border-badge-text/20">New</Badge>
      case "active":
        return <Badge className="bg-blue-100 text-blue-800 border-blue-200">Active</Badge>
      case "pending":
        return <Badge className="bg-yellow-100 text-yellow-800 border-yellow-200">Pending</Badge>
      case "completed":
        return <Badge className="bg-gray-100 text-gray-800 border-gray-200">Completed</Badge>
      default:
        return <Badge variant="secondary">{status}</Badge>
    }
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold text-foreground">Admin Dashboard</h1>
        <p className="text-muted-foreground mt-1">
          Platform overview and management tools
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Startups</CardTitle>
            <Building2 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.totalStartups}</div>
            <p className="text-xs text-muted-foreground">
              +12% from last month
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Users</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.totalUsers}</div>
            <p className="text-xs text-muted-foreground">
              +8% from last month
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Deals Uploaded</CardTitle>
            <FileText className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.dealsUploaded}</div>
            <p className="text-xs text-muted-foreground">
              +23% from last month
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending Verifications</CardTitle>
            <AlertTriangle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-yellow-600">{kpis.pendingVerifications}</div>
            <p className="text-xs text-muted-foreground">
              Requires attention
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Monthly Signups Chart */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <TrendingUp className="mr-2 h-5 w-5" />
              Monthly Sign-ups
            </CardTitle>
            <CardDescription>User registration trends over time</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 flex items-center justify-center bg-muted/20 rounded-lg">
              <div className="text-center text-muted-foreground">
                <BarChart3 className="mx-auto h-12 w-12 mb-4" />
                <p>Chart visualization</p>
                <p className="text-sm">Line chart showing monthly sign-ups</p>
                <p className="text-xs mt-2 font-medium">Current month: {kpis.monthlySignups} sign-ups</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Weekly Deals Chart */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <BarChart3 className="mr-2 h-5 w-5" />
              Deals Uploaded per Week
            </CardTitle>
            <CardDescription>Deal submission activity</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 flex items-center justify-center bg-muted/20 rounded-lg">
              <div className="text-center text-muted-foreground">
                <FileText className="mx-auto h-12 w-12 mb-4" />
                <p>Chart visualization</p>
                <p className="text-sm">Bar chart showing weekly deal uploads</p>
                <p className="text-xs mt-2 font-medium">This week: {kpis.weeklyDeals} deals</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Content Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* User Distribution */}
        <Card>
          <CardHeader>
            <CardTitle>Users by Role</CardTitle>
            <CardDescription>Distribution of user types</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {usersByRole.map((item, index) => (
                <div key={index} className="flex items-center justify-between">
                  <div className="flex items-center">
                    <div className="w-3 h-3 bg-primary rounded-full mr-3" style={{
                      backgroundColor: `hsl(${index * 60}, 70%, 50%)`
                    }} />
                    <span className="text-sm font-medium">{item.role}</span>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold">{item.count}</div>
                    <div className="text-xs text-muted-foreground">{item.percentage}%</div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Recent Activity */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Activity</CardTitle>
              <CardDescription>Latest platform events</CardDescription>
            </div>
            <Button variant="outline" size="sm">
              View All
            </Button>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {recentActivity.map((activity) => (
                <div key={activity.id} className="flex items-center space-x-3 p-3 border rounded-lg hover:bg-muted/50 transition-colors">
                  {getActivityIcon(activity.type)}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">{activity.message}</p>
                    <p className="text-xs text-muted-foreground">{activity.time}</p>
                  </div>
                  {getStatusBadge(activity.status)}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Quick Actions */}
      <Card>
        <CardHeader>
          <CardTitle>Quick Actions</CardTitle>
          <CardDescription>Common admin tasks</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Button variant="outline" className="h-auto flex-col py-4">
              <Users className="h-6 w-6 mb-2" />
              <span>Manage Users</span>
            </Button>
            <Button variant="outline" className="h-auto flex-col py-4">
              <Building2 className="h-6 w-6 mb-2" />
              <span>Review Startups</span>
            </Button>
            <Button variant="outline" className="h-auto flex-col py-4">
              <FileText className="h-6 w-6 mb-2" />
              <span>Approve Deals</span>
            </Button>
            <Button variant="outline" className="h-auto flex-col py-4">
              <BarChart3 className="h-6 w-6 mb-2" />
              <span>View Analytics</span>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

export default AdminDashboard