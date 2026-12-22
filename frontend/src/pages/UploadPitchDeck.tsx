import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { AlertCircle, CheckCircle2, Download, Eye, FileText, Upload, X } from "lucide-react"
import { useNavigate } from "react-router-dom"
import { useToast } from "@/hooks/use-toast"

interface ParsedField {
  id: string
  label: string
  value: string
  confidence: number
  type: "text" | "number" | "url" | "email"
}

const UploadPitchDeck = () => {
  const [step, setStep] = useState(1) // 1: Upload, 2: Processing, 3: Review, 4: Data Room
  const [uploadMethod, setUploadMethod] = useState<"file" | "url" | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [url, setUrl] = useState("")
  const [isProcessing, setIsProcessing] = useState(false)
  const [processingProgress, setProcessingProgress] = useState(0)
  const [dataRoomUrl, setDataRoomUrl] = useState("")
  const [parsedFields, setParsedFields] = useState<ParsedField[]>([])
  const [showAllFields, setShowAllFields] = useState(false)
  const navigate = useNavigate()
  const { toast } = useToast()

  // Mock parsed data with confidence scores
  const mockParsedData: ParsedField[] = [
    { id: "1", label: "Company Name", value: "TechFlow AI", confidence: 95, type: "text" },
    { id: "2", label: "Industry", value: "Artificial Intelligence", confidence: 90, type: "text" },
    { id: "3", label: "Funding Goal", value: "$2,000,000", confidence: 88, type: "text" },
    { id: "4", label: "Company Website", value: "https://techflow.ai", confidence: 92, type: "url" },
    { id: "5", label: "Founder Email", value: "founder@techflow.ai", confidence: 87, type: "email" },
    { id: "6", label: "Team Size", value: "8", confidence: 85, type: "number" },
    { id: "7", label: "Revenue Model", value: "SaaS subscription", confidence: 78, type: "text" },
    { id: "8", label: "Market Size", value: "$50B", confidence: 82, type: "text" },
    { id: "9", label: "Stage", value: "Series A", confidence: 94, type: "text" },
    { id: "10", label: "Location", value: "San Francisco, CA", confidence: 89, type: "text" },
    { id: "11", label: "Founded Year", value: "2022", confidence: 91, type: "number" },
    { id: "12", label: "Key Technology", value: "Machine Learning, NLP", confidence: 76, type: "text" }
  ]

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0]
    if (selectedFile) {
      const allowedTypes = ['application/pdf', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation']
      if (allowedTypes.includes(selectedFile.type)) {
        setFile(selectedFile)
      } else {
        toast({
          title: "Invalid file type",
          description: "Please upload a PDF, PPT, or PPTX file.",
          variant: "destructive"
        })
      }
    }
  }

  const handleUpload = async () => {
    if (!file && !url) return

    setIsProcessing(true)
    setStep(2)
    
    // Simulate processing with progress
    for (let i = 0; i <= 100; i += 10) {
      setTimeout(() => setProcessingProgress(i), i * 50)
    }

    // Simulate API call delay
    setTimeout(() => {
      setParsedFields(mockParsedData)
      setIsProcessing(false)
      setStep(3)
      toast({
        title: "Pitch deck parsed successfully",
        description: "Please review the extracted information below."
      })
    }, 5000)
  }

  const handleFieldChange = (id: string, value: string) => {
    setParsedFields(prev => 
      prev.map(field => 
        field.id === id ? { ...field, value } : field
      )
    )
  }

  const handleSubmit = () => {
    // Simulate deal creation
    toast({
      title: "Deal created successfully!",
      description: "Your startup profile has been created and your pitch deck has been processed."
    })
    setStep(4)
  }

  const handleComplete = () => {
    navigate("/deal/1") // Navigate to the created deal
  }

  const lowConfidenceFields = parsedFields.filter(field => field.confidence < 85)
  const highConfidenceFields = parsedFields.filter(field => field.confidence >= 85)

  return (
    <div className="min-h-screen bg-background p-4">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-foreground mb-4">Upload your pitch deck and our AI will create your deal page.</h1>
          <p className="text-lg text-muted-foreground">
            Upload your pitch deck to automatically extract key information about your startup.
          </p>
        </div>

        {/* Progress Indicator */}
        <div className="flex items-center justify-center space-x-2 mb-8">
          {[1, 2, 3, 4].map((stepNum) => (
            <div key={stepNum} className="flex items-center">
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${
                  stepNum <= step
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {stepNum}
              </div>
              {stepNum < 4 && (
                <div
                  className={`w-12 h-0.5 mx-2 ${
                    stepNum < step ? "bg-primary" : "bg-muted"
                  }`}
                />
              )}
            </div>
          ))}
        </div>

        {/* Step 1: Upload */}
        {step === 1 && (
          <div className="space-y-6">
            {/* Main File Upload - Full Width and Prominent */}
            <Card className={`cursor-pointer transition-all hover:shadow-md border-2 ${uploadMethod === "file" ? "ring-2 ring-primary border-primary bg-primary/5" : "border-dashed border-muted-foreground/30"}`}>
              <CardContent className="p-8 text-center" onClick={() => setUploadMethod("file")}>
                <Upload className="h-16 w-16 mx-auto text-primary mb-4" />
                <h3 className="text-xl font-semibold mb-2">Upload File</h3>
                <p className="text-muted-foreground mb-6">
                  Supported formats: PDF, PPT, PPTX (max 10MB)
                </p>
                {uploadMethod === "file" && (
                  <div className="space-y-4">
                    <Input
                      type="file"
                      accept=".pdf,.ppt,.pptx"
                      onChange={handleFileChange}
                      className="cursor-pointer h-12 text-base"
                    />
                    {file && (
                      <div className="flex items-center justify-center space-x-2 text-sm text-green-600 bg-green-50 p-3 rounded-lg">
                        <CheckCircle2 className="h-5 w-5" />
                        <span className="font-medium">{file.name}</span>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* OR Divider */}
            <div className="relative flex items-center justify-center">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-muted-foreground/20"></div>
              </div>
              <div className="relative bg-background px-4">
                <span className="text-sm text-muted-foreground font-medium">OR</span>
              </div>
            </div>

            {/* Secondary Link Option - Smaller */}
            <Card className={`cursor-pointer transition-all hover:shadow-sm ${uploadMethod === "url" ? "ring-2 ring-primary border-primary bg-primary/5" : ""}`}>
              <CardContent className="p-6 text-center" onClick={() => setUploadMethod("url")}>
                <FileText className="h-8 w-8 mx-auto text-muted-foreground mb-3" />
                <h3 className="font-medium mb-2">(or provide a link)</h3>
                <p className="text-sm text-muted-foreground mb-4">
                  Link to Google Drive, Dropbox, etc.
                </p>
                {uploadMethod === "url" && (
                  <div className="space-y-4">
                    <Input
                      placeholder="Link to Google Drive, Dropbox, etc."
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      className="h-10"
                    />
                  </div>
                )}
              </CardContent>
            </Card>

            <Button 
              onClick={handleUpload} 
              disabled={(!file && !url) || isProcessing}
              className="w-full h-12 text-base font-medium"
            >
              Process Pitch Deck
            </Button>
          </div>
        )}

        {/* Step 2: Processing */}
        {step === 2 && (
          <Card>
            <CardContent className="p-8 text-center">
              <div className="space-y-6">
                <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-primary mx-auto"></div>
                <div>
                  <h3 className="text-lg font-medium mb-2">Upload your pitch deck and our AI will create your deal page.</h3>
                  <p className="text-muted-foreground mb-4">
                    Processing your pitch deck — our AI is analyzing and extracting key information…
                  </p>
                  <Progress value={processingProgress} className="w-full max-w-md mx-auto" />
                  <p className="text-sm text-muted-foreground mt-2">{processingProgress}% complete</p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Step 3: Review Parsed Data */}
        {step === 3 && (
          <div className="space-y-6">
            {/* Low Confidence Fields - Always Visible */}
            {lowConfidenceFields.length > 0 && (
              <Card className="border-amber-200 bg-amber-50/50">
                <CardHeader>
                  <CardTitle className="flex items-center space-x-2">
                    <AlertCircle className="h-5 w-5 text-amber-500" />
                    <span>Please Review These Fields</span>
                  </CardTitle>
                  <CardDescription>
                    Verifying this data will help your startup stand out.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {lowConfidenceFields.map((field) => (
                      <div key={field.id} className="space-y-2">
                        <div className="flex items-center justify-between">
                          <Label htmlFor={field.id} className="font-medium">{field.label}</Label>
                          <span className="text-xs text-amber-600 font-medium bg-amber-100 px-2 py-1 rounded">
                            {field.confidence}% confidence
                          </span>
                        </div>
                        <Input
                          id={field.id}
                          value={field.value}
                          onChange={(e) => handleFieldChange(field.id, e.target.value)}
                          className="border-amber-200 focus:border-amber-500 bg-white"
                        />
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* High Confidence Fields - Collapsed/Expanded */}
            {highConfidenceFields.length > 0 && (
              <Card className="border-green-200 bg-green-50/50">
                <CardHeader>
                  <CardTitle className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <CheckCircle2 className="h-5 w-5 text-green-500" />
                      <span>Verified Information</span>
                    </div>
                    <Button 
                      variant="outline" 
                      size="sm"
                      onClick={() => setShowAllFields(!showAllFields)}
                      className="border-green-300 hover:bg-green-100"
                    >
                      <Eye className="h-4 w-4 mr-2" />
                      {showAllFields ? "Hide" : "View All"}
                    </Button>
                  </CardTitle>
                  <CardDescription>
                    We're confident about this data. Review & edit if needed.
                  </CardDescription>
                </CardHeader>
                {showAllFields && (
                  <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {highConfidenceFields.map((field) => (
                        <div key={field.id} className="space-y-2">
                          <div className="flex items-center justify-between">
                            <Label htmlFor={field.id} className="font-medium">{field.label}</Label>
                            <span className="text-xs text-green-600 font-medium bg-green-100 px-2 py-1 rounded">
                              {field.confidence}% confidence
                            </span>
                          </div>
                          <Input
                            id={field.id}
                            value={field.value}
                            onChange={(e) => handleFieldChange(field.id, e.target.value)}
                            className="border-green-200 focus:border-green-500 bg-white"
                          />
                        </div>
                      ))}
                    </div>
                  </CardContent>
                )}
              </Card>
            )}

            <Button onClick={handleSubmit} className="w-full h-12 text-base font-medium">
              Create My Deal
            </Button>
          </div>
        )}

        {/* Step 4: Deal Page Ready */}
        {step === 4 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <CheckCircle2 className="h-5 w-5 text-green-500" />
                <span>Deal Created Successfully!</span>
              </CardTitle>
              <CardDescription className="text-lg font-medium text-green-600 mt-2">
                Your AI Deal Page is Ready!
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="bg-green-50 border border-green-200 rounded-lg p-6">
                <h4 className="font-semibold text-green-800 mb-4 text-lg">What's been created:</h4>
                <ul className="text-green-700 space-y-3">
                  <li className="flex items-start space-x-3">
                    <CheckCircle2 className="h-5 w-5 mt-0.5 text-green-600" />
                    <span className="font-medium">Your custom deal page ready for investors</span>
                  </li>
                  <li className="flex items-start space-x-3">
                    <CheckCircle2 className="h-5 w-5 mt-0.5 text-green-600" />
                    <span className="font-medium">Pitch deck stored in your secure dataroom</span>
                  </li>
                  <li className="flex items-start space-x-3">
                    <CheckCircle2 className="h-5 w-5 mt-0.5 text-green-600" />
                    <span className="font-medium">AI deal scoring</span>
                  </li>
                  <li className="flex items-start space-x-3">
                    <CheckCircle2 className="h-5 w-5 mt-0.5 text-green-600" />
                    <span className="font-medium">Deal page URL for sharing with investors</span>
                  </li>
                </ul>
              </div>

              <div className="space-y-4">
                <Label htmlFor="dataRoomUrl" className="text-base font-medium">External Data Room URL (Optional)</Label>
                <Input
                  id="dataRoomUrl"
                  placeholder="If you have an existing data room (Dropbox, Google Drive, etc.), you can link it here."
                  value={dataRoomUrl}
                  onChange={(e) => setDataRoomUrl(e.target.value)}
                  className="h-12"
                />
              </div>

              <div className="flex justify-center pt-4">
                <Button onClick={handleComplete} className="px-12 py-3 text-lg font-medium">
                  View My Deal
                </Button>
              </div>

              {dataRoomUrl && (
                <div className="flex justify-center">
                  <Button variant="outline" className="px-8 py-2">
                    Save Data Room URL
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}

export default UploadPitchDeck