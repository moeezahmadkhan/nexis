import { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { BRAND } from "@/config/brand"
import { 
  Search, 
  BookOpen, 
  Video, 
  FileText, 
  ExternalLink,
  HelpCircle,
  MessageCircle,
  Mail,
  Phone,
  Clock,
  CheckCircle,
  ArrowRight,
  Download,
  Play
} from "lucide-react"

const HelpDocs = () => {
  const [searchTerm, setSearchTerm] = useState("")

  // Mock help articles
  const helpArticles = [
    {
      id: 1,
      title: `Getting Started with ${BRAND.name}`,
      description: "Learn the basics of creating your first deal room and uploading pitch decks",
      category: "Getting Started",
      type: "article",
      readTime: "5 min read",
      popular: true
    },
    {
      id: 2,
      title: "How to Upload Your Pitch Deck",
      description: "Step-by-step guide to uploading and parsing your pitch deck with AI",
      category: "Deals",
      type: "video",
      readTime: "3 min watch",
      popular: true
    },
    {
      id: 3,
      title: "Understanding Quality Scores",
      description: "Learn how our AI calculates and improves your deal quality scores",
      category: "Features",
      type: "article",
      readTime: "4 min read",
      popular: false
    },
    {
      id: 4,
      title: "Managing Your Profile",
      description: "Complete guide to updating your profile and company information",
      category: "Account",
      type: "article",
      readTime: "3 min read",
      popular: false
    },
    {
      id: 5,
      title: "Google Drive Integration",
      description: "How to set up and use Google Drive data rooms for your deals",
      category: "Integrations",
      type: "video",
      readTime: "6 min watch",
      popular: true
    },
    {
      id: 6,
      title: "Admin Dashboard Overview",
      description: "Complete guide to using the admin dashboard and managing users",
      category: "Admin",
      type: "article",
      readTime: "8 min read",
      popular: false
    }
  ]

  // Mock FAQs
  const faqs = [
    {
      question: "What file types can I upload for my pitch deck?",
      answer: "You can upload PDF, PowerPoint (PPT, PPTX), and Word documents. Maximum file size is 50MB."
    },
    {
      question: "How does the AI quality scoring work?",
      answer: "Our AI analyzes your pitch deck for completeness, clarity, market opportunity, and presentation quality to generate a score from 0-100."
    },
    {
      question: "Can I edit the information after AI parsing?",
      answer: "Yes, all parsed information can be edited and updated after the AI analysis is complete."
    },
    {
      question: "How do I share my deal room with investors?",
      answer: "You can share your deal room via the generated Google Drive link or invite specific investors through the platform."
    },
    {
      question: "Is my data secure?",
      answer: "Yes, we use enterprise-grade security with encryption at rest and in transit. All data is stored securely and access is controlled."
    }
  ]

  const filteredArticles = helpArticles.filter(article =>
    article.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
    article.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
    article.category.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const getTypeIcon = (type: string) => {
    switch (type) {
      case "video":
        return <Video className="h-4 w-4 text-blue-600" />
      case "article":
        return <FileText className="h-4 w-4 text-green-600" />
      default:
        return <BookOpen className="h-4 w-4 text-gray-600" />
    }
  }

  const getCategoryColor = (category: string) => {
    switch (category) {
      case "Getting Started":
        return "bg-blue-100 text-blue-800 border-blue-200"
      case "Deals":
        return "bg-green-100 text-green-800 border-green-200"
      case "Features":
        return "bg-purple-100 text-purple-800 border-purple-200"
      case "Account":
        return "bg-orange-100 text-orange-800 border-orange-200"
      case "Integrations":
        return "bg-cyan-100 text-cyan-800 border-cyan-200"
      case "Admin":
        return "bg-red-100 text-red-800 border-red-200"
      default:
        return "bg-gray-100 text-gray-800 border-gray-200"
    }
  }

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="text-center space-y-4">
        <h1 className="text-4xl font-bold text-foreground">Help Center</h1>
        <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
          Find answers, get support, and learn how to make the most of {BRAND.name}
        </p>
        
        {/* Search */}
        <div className="relative max-w-md mx-auto">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
          <Input
            placeholder="Search help articles..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10 h-12"
          />
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="border-blue-200 bg-blue-50 hover:bg-blue-100 transition-colors cursor-pointer">
          <CardContent className="p-6 text-center">
            <MessageCircle className="mx-auto h-12 w-12 text-blue-600 mb-4" />
            <h3 className="font-semibold text-blue-900 mb-2">Live Chat</h3>
            <p className="text-sm text-blue-700">
              Get instant help from our support team
            </p>
            <Button variant="outline" className="mt-4 border-blue-300 text-blue-700 hover:bg-blue-200">
              Start Chat
            </Button>
          </CardContent>
        </Card>

        <Card className="border-green-200 bg-green-50 hover:bg-green-100 transition-colors cursor-pointer">
          <CardContent className="p-6 text-center">
            <Mail className="mx-auto h-12 w-12 text-green-600 mb-4" />
            <h3 className="font-semibold text-green-900 mb-2">Email Support</h3>
            <p className="text-sm text-green-700">
              Send us a detailed message about your issue
            </p>
            <Button variant="outline" className="mt-4 border-green-300 text-green-700 hover:bg-green-200">
              Send Email
            </Button>
          </CardContent>
        </Card>

        <Card className="border-purple-200 bg-purple-50 hover:bg-purple-100 transition-colors cursor-pointer">
          <CardContent className="p-6 text-center">
            <Phone className="mx-auto h-12 w-12 text-purple-600 mb-4" />
            <h3 className="font-semibold text-purple-900 mb-2">Phone Support</h3>
            <p className="text-sm text-purple-700">
              Speak directly with our support team
            </p>
            <Button variant="outline" className="mt-4 border-purple-300 text-purple-700 hover:bg-purple-200">
              Call Now
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Popular Articles */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center">
            <BookOpen className="mr-2 h-5 w-5" />
            Popular Articles
          </CardTitle>
          <CardDescription>
            Most helpful articles and guides
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredArticles.filter(article => article.popular).map((article) => (
              <div key={article.id} className="border rounded-lg p-4 hover:bg-muted/50 transition-colors cursor-pointer">
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center space-x-2">
                    {getTypeIcon(article.type)}
                    <Badge className={getCategoryColor(article.category)}>
                      {article.category}
                    </Badge>
                  </div>
                  <span className="text-xs text-muted-foreground">{article.readTime}</span>
                </div>
                <h4 className="font-medium mb-2">{article.title}</h4>
                <p className="text-sm text-muted-foreground mb-3">{article.description}</p>
                <div className="flex items-center text-tag-text text-sm hover:underline">
                  Read more <ArrowRight className="ml-1 h-3 w-3" />
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* All Articles */}
        <Card>
          <CardHeader>
            <CardTitle>All Articles</CardTitle>
            <CardDescription>
              Browse all help articles and guides
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {filteredArticles.map((article) => (
                <div key={article.id} className="flex items-center space-x-3 p-3 border rounded-lg hover:bg-muted/50 transition-colors cursor-pointer">
                  {getTypeIcon(article.type)}
                  <div className="flex-1 min-w-0">
                    <h5 className="font-medium truncate">{article.title}</h5>
                    <div className="flex items-center space-x-2 mt-1">
                      <Badge variant="secondary" className="text-xs">
                        {article.category}
                      </Badge>
                      <span className="text-xs text-muted-foreground">{article.readTime}</span>
                    </div>
                  </div>
                  <ExternalLink className="h-4 w-4 text-muted-foreground" />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* FAQs */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <HelpCircle className="mr-2 h-5 w-5" />
              Frequently Asked Questions
            </CardTitle>
            <CardDescription>
              Quick answers to common questions
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {faqs.map((faq, index) => (
                <div key={index} className="space-y-2">
                  <h5 className="font-medium text-sm">{faq.question}</h5>
                  <p className="text-sm text-muted-foreground">{faq.answer}</p>
                  {index < faqs.length - 1 && <Separator />}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Resources */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center text-base">
              <Video className="mr-2 h-4 w-4" />
              Video Tutorials
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm">Platform Overview</span>
                <Play className="h-4 w-4 text-primary" />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm">Creating Your First Deal</span>
                <Play className="h-4 w-4 text-primary" />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm">Admin Dashboard Tour</span>
                <Play className="h-4 w-4 text-primary" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center text-base">
              <Download className="mr-2 h-4 w-4" />
              Downloads
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm">User Guide PDF</span>
                <Download className="h-4 w-4 text-primary" />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm">API Documentation</span>
                <Download className="h-4 w-4 text-primary" />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm">Admin Manual</span>
                <Download className="h-4 w-4 text-primary" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center text-base">
              <Clock className="mr-2 h-4 w-4" />
              Support Hours
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span>Monday - Friday</span>
                <span>9 AM - 6 PM PST</span>
              </div>
              <div className="flex justify-between">
                <span>Saturday</span>
                <span>10 AM - 4 PM PST</span>
              </div>
              <div className="flex justify-between">
                <span>Sunday</span>
                <span>Closed</span>
              </div>
              <Separator />
              <div className="flex items-center space-x-2">
                <CheckCircle className="h-4 w-4 text-green-600" />
                <span className="text-green-600">Currently Online</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Contact Info */}
      <Card className="bg-muted/30">
        <CardContent className="p-6 text-center">
          <h3 className="font-semibold mb-4">Still Need Help?</h3>
          <p className="text-muted-foreground mb-4">
            Can't find what you're looking for? Our support team is here to help.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Button>
              <MessageCircle className="mr-2 h-4 w-4" />
              Contact Support
            </Button>
            <Button variant="outline">
              <Mail className="mr-2 h-4 w-4" />
              {BRAND.supportEmail}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

export default HelpDocs