import { useEffect, useMemo, useRef, useState } from 'react'
import './AdminDashboard.css'
import SharedChat from './SharedChat'

function AdminDashboard({ onLogout }) {
    const fileInputRef = useRef(null)
    const profilePhotoInputRef = useRef(null)

    const [profilePhoto, setProfilePhoto] = useState(
        () => localStorage.getItem('admin_profile_photo') || ''
    )

    const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false)
    const [activePage, setActivePage] = useState('Dashboard')
    const [isSidebarVisible, setIsSidebarVisible] = useState(true)
    const [sidebarSearch, setSidebarSearch] = useState('')
    const [documents, setDocuments] = useState([])
    const [searchTerm, setSearchTerm] = useState('')
    const [fromDate, setFromDate] = useState('')
    const [toDate, setToDate] = useState('')
    const [isUploading, setIsUploading] = useState(false)
    const [uploadMessage, setUploadMessage] = useState('')
    const [uploadError, setUploadError] = useState(false)
    const [summarizingIds, setSummarizingIds] = useState([])
    const [visiblePreviews, setVisiblePreviews] = useState([])
    const [theme, setTheme] = useState('dark')
    const [question, setQuestion] = useState('')
    const [chatMessages, setChatMessages] = useState([])
    const [activeChatId, setActiveChatId] = useState(null)
    const [adminChatHistory, setAdminChatHistory] = useState(() => {
        try {
            const savedHistory = localStorage.getItem(
                'local_ai_admin_chat_history'
            )

            return savedHistory ? JSON.parse(savedHistory) : []
        } catch (error) {
            console.error('Could not load admin chat history:', error)
            return []
        }
    })
    const [activities, setActivities] = useState([])
    const [activityFromDate, setActivityFromDate] = useState('')
    const [activityToDate, setActivityToDate] = useState('')
    const [pendingEmployees, setPendingEmployees] = useState([])
    const [isLoadingEmployees, setIsLoadingEmployees] = useState(false)
    const [processingEmployee, setProcessingEmployee] = useState(null)
    const [employeeRequestError, setEmployeeRequestError] = useState('')
    const [isLoadingDocuments, setIsLoadingDocuments] = useState(true)
    const [isLoadingActivity, setIsLoadingActivity] = useState(false)
    const [isAsking, setIsAsking] = useState(false)

    const readyCount = documents.filter(
        (doc) => doc.status === 'Ready'
    ).length

    const filteredDocuments = useMemo(() => {
        return documents.filter((doc) => {
            const matchesSearch = doc.name
                .toLowerCase()
                .includes(searchTerm.toLowerCase())

            const documentDate = doc.uploadedAt
                ? new Date(doc.uploadedAt)
                : null

            const matchesFromDate = !fromDate || (
                documentDate &&
                documentDate >= new Date(`${fromDate}T00:00:00`)
            )

            const matchesToDate = !toDate || (
                documentDate &&
                documentDate <= new Date(`${toDate}T23:59:59.999`)
            )

            return matchesSearch && matchesFromDate && matchesToDate
        })
    }, [documents, searchTerm, fromDate, toDate])

    const filteredActivities = useMemo(() => {
        return activities.filter((activity) => {
            if (!activity.created_at) return false

            const activityDate = new Date(activity.created_at)

            const matchesFrom =
                !activityFromDate ||
                activityDate >= new Date(`${activityFromDate}T00:00:00`)

            const matchesTo =
                !activityToDate ||
                activityDate <= new Date(`${activityToDate}T23:59:59.999`)

            return matchesFrom && matchesTo
        })
    }, [activities, activityFromDate, activityToDate])

    function openFilePicker() {
        fileInputRef.current?.click()
    }

    function showPage(page) {
        setActivePage(page)
        setUploadMessage('')

        // Close sidebar after selecting a menu item
        setIsSidebarVisible(false)

        if (page === 'Activity & Logs') {
            loadActivities()
        }

        if (page === 'Team & Members') {
            loadEmployeeRequests()
        }
    }
    function handleLogout() {
        if (typeof onLogout === 'function') {
            onLogout()
        } else {
            localStorage.removeItem('access_token')
            localStorage.removeItem('user_role')
            window.location.reload()
        }
    }
    function handleProfilePhotoChange(event) {
        const file = event.target.files?.[0]

        if (!file) return

        if (!file.type.startsWith('image/')) {
            alert('Please select an image file.')
            return
        }

        if (file.size > 2 * 1024 * 1024) {
            alert('Image size must be below 2 MB.')
            return
        }

        const reader = new FileReader()

        reader.onload = () => {
            const imageData = reader.result

            try {
                localStorage.setItem('admin_profile_photo', imageData)
                setProfilePhoto(imageData)
            } catch {
                alert('Could not save the profile photo.')
            }
        }

        reader.readAsDataURL(file)
        event.target.value = ''
    }
    async function loadActivities() {

        try {

            setIsLoadingActivity(true)

            const response = await fetch(
                'http://127.0.0.1:8000/activity'
            )

            const data = await response.json()

            if (!response.ok) {
                throw new Error(data.detail || 'Could not load activity.')
            }

            setActivities(data.activities || [])

        } catch (error) {

            console.error('Activity loading error:', error)

        } finally {

            setIsLoadingActivity(false)

        }
    }
    // ===== DASHBOARD ANALYTICS DATA =====


    async function loadEmployeeRequests() {
        try {
            setIsLoadingEmployees(true)
            setEmployeeRequestError('')

            const token = localStorage.getItem('access_token')

            const response = await fetch(
                'http://127.0.0.1:8000/auth/employee-requests',
                {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            )

            const data = await response.json()

            if (!response.ok) {
                throw new Error(data.detail || 'Could not load employee requests.')
            }

            setPendingEmployees(data.employees || [])

        } catch (error) {
            setEmployeeRequestError(error.message)
        } finally {
            setIsLoadingEmployees(false)
        }
    }

    async function updateEmployeeStatus(userId, action) {
        try {
            setProcessingEmployee(userId)

            const token = localStorage.getItem('access_token')

            const response = await fetch(
                `http://127.0.0.1:8000/auth/employee-requests/${userId}/${action}`,
                {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            )

            const data = await response.json()

            if (!response.ok) {
                throw new Error(data.detail || 'Could not update employee.')
            }

            alert(data.message || 'Employee status updated.')

            await loadEmployeeRequests()

        } catch (error) {
            alert(error.message)
        } finally {
            setProcessingEmployee(null)
        }
    }
    // Load all PDFs from SQLite database
    async function loadDocuments() {
        try {
            setIsLoadingDocuments(true)

            const response = await fetch('http://127.0.0.1:8000/documents')

            const data = await response.json()

            if (!response.ok) {
                throw new Error(data.detail || 'Could not load documents.')
            }

            const loadedDocuments = data.documents.map((file) => ({
                id: file.id,
                name: file.filename,
                saved_as: file.saved_as,
                size: `${(file.size_bytes / 1024 / 1024).toFixed(2)} MB`,
                sizeBytes: file.size_bytes || 0,
                uploadedAt: file.uploaded_at || null,
                status: file.summary
                    ? 'Ready'
                    : file.status?.includes('failed')
                        ? 'Failed'
                        : 'Uploaded',
                date: file.uploaded_at
                    ? new Date(file.uploaded_at).toLocaleString()
                    : '',
                summary: file.summary || '',
                error: ''
            }))

            setDocuments(loadedDocuments)

        } catch (error) {
            console.error('Document loading error:', error)
            setUploadError(true)
            setUploadMessage(error.message)

        } finally {
            setIsLoadingDocuments(false)
        }
    }


    // Load documents and activities when Admin Dashboard opens
    useEffect(() => {
        loadDocuments()
        loadActivities()
    }, [])

    async function handleFileChange(event) {
        const files = Array.from(event.target.files || [])
        if (!files.length) return

        const pdfFiles = files.filter(
            (file) =>
                file.type === 'application/pdf' ||
                file.name.toLowerCase().endsWith('.pdf')
        )

        if (!pdfFiles.length) {
            setUploadError(true)
            setUploadMessage('Please select PDF files only.')
            event.target.value = ''
            return
        }

        const formData = new FormData()
        pdfFiles.forEach((file) => formData.append('files', file))

        try {
            setIsUploading(true)
            setUploadError(false)
            setUploadMessage('Uploading documents...')

            const response = await fetch('http://127.0.0.1:8000/upload', {
                method: 'POST',
                body: formData
            })

            const data = await response.json()

            if (!response.ok) {
                throw new Error(data.detail || 'Upload failed.')
            }

            const newDocuments = data.files.map((file) => ({
                id: file.id,
                name: file.filename,
                saved_as: file.saved_as,
                size: `${(file.size_bytes / 1024 / 1024).toFixed(2)} MB`,
                sizeBytes: file.size_bytes || 0,
                uploadedAt: file.uploaded_at || new Date().toISOString(),
                status: file.status?.includes('failed') ? 'Failed' : 'Uploaded',
                date: file.uploaded_at
                    ? new Date(file.uploaded_at).toLocaleString()
                    : new Date().toLocaleString(),
                summary: '',
                error: ''
            }))

            setDocuments((previous) => [...newDocuments, ...previous])
            setActivePage('My Files')
            setUploadError(false)
            setUploadMessage(`${data.total_files} PDF file(s) uploaded successfully.`)

        } catch (error) {
            setUploadError(true)
            setUploadMessage(error.message)

        } finally {
            setIsUploading(false)
            event.target.value = ''
        }
    }

    async function handleGenerateSummary(doc) {
        if (!doc.saved_as) return

        try {
            setSummarizingIds((previous) => [...previous, doc.id])

            setDocuments((previous) =>
                previous.map((item) =>
                    item.id === doc.id
                        ? { ...item, status: 'Processing', error: '' }
                        : item
                )
            )

            const response = await fetch(
                'http://127.0.0.1:8000/summarize-pdfs',
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ filenames: [doc.saved_as] })
                }
            )

            const data = await response.json()

            if (!response.ok) {
                throw new Error(data.detail || 'Summary generation failed.')
            }

            const result = data.files?.[0]

            if (!result?.summary) {
                throw new Error(result?.error || 'Summary was not returned.')
            }

            setDocuments((previous) =>
                previous.map((item) =>
                    item.id === doc.id
                        ? { ...item, summary: result.summary, status: 'Ready', error: '' }
                        : item
                )
            )

            setVisiblePreviews((previous) =>
                previous.includes(doc.id) ? previous : [...previous, doc.id]
            )

        } catch (error) {
            setDocuments((previous) =>
                previous.map((item) =>
                    item.id === doc.id
                        ? { ...item, status: 'Failed', error: error.message }
                        : item
                )
            )

        } finally {
            setSummarizingIds((previous) =>
                previous.filter((id) => id !== doc.id)
            )
        }
    }

    function togglePreview(id) {
        setVisiblePreviews((previous) =>
            previous.includes(id)
                ? previous.filter((item) => item !== id)
                : [...previous, id]
        )
    }

    async function deleteDocument(id) {

        const confirmed = window.confirm(
            'Are you sure you want to permanently delete this PDF?'
        )

        if (!confirmed) return

        try {

            const response = await fetch(
                `http://127.0.0.1:8000/documents/${id}`,
                {
                    method: 'DELETE'
                }
            )

            const data = await response.json()

            if (!response.ok) {
                throw new Error(data.detail || 'PDF deletion failed.')
            }

            // Remove from React state after server confirms deletion
            setDocuments((previous) =>
                previous.filter((doc) => doc.id !== id)
            )

            setVisiblePreviews((previous) =>
                previous.filter((item) => item !== id)
            )

            setUploadError(false)
            setUploadMessage('PDF deleted successfully.')

        } catch (error) {

            setUploadError(true)
            setUploadMessage(error.message)

        }
    }

    async function handleAdminQuestion(event) {

        event.preventDefault()

        if (!question.trim() || isAsking) return

        const userQuestion = question.trim()

        setChatMessages((previous) => [
            ...previous,
            {
                role: 'user',
                text: userQuestion
            }
        ])

        setQuestion('')
        setIsAsking(true)

        try {

            const response = await fetch(
                'http://127.0.0.1:8000/ask',
                {
                    method: 'POST',

                    headers: {
                        'Content-Type': 'application/json'
                    },

                    body: JSON.stringify({
                        question: userQuestion,
                        user_name: 'Admin'
                    })
                }
            )

            const data = await response.json()

            if (!response.ok) {
                throw new Error(data.detail || 'AI response failed.')
            }

            setChatMessages((previous) => [
                ...previous,
                {
                    role: 'assistant',
                    text: data.answer || 'No answer returned.'
                }
            ])

        } catch (error) {

            setChatMessages((previous) => [
                ...previous,
                {
                    role: 'system',
                    text: error.message
                }
            ])

        } finally {

            setIsAsking(false)

        }
    }

    function renderDocumentCard(doc) {
        const isSummarizing = summarizingIds.includes(doc.id)
        const isPreviewVisible = visiblePreviews.includes(doc.id)

        return (
            <article className="file-card" key={doc.id}>
                <div className="file-card-top">
                    <div className="file-art">
                        <span>PDF</span>
                        <b>▤</b>
                    </div>

                    <button
                        className="file-delete"
                        onClick={() => deleteDocument(doc.id)}
                        title="Remove from dashboard"
                    >
                        ×
                    </button>
                </div>

                <h3 title={doc.name}>
                    <a
                        href={`http://127.0.0.1:8000/documents/${doc.id}/file`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="file-name-link"
                    >
                        {doc.name}
                    </a>
                </h3>
                <p className="file-meta">{doc.size} <span>•</span> {doc.status}</p>

                <div className="file-card-divider"></div>

                <div className="file-card-actions">
                    <button
                        className="small-outline-button"
                        onClick={() => handleGenerateSummary(doc)}
                        disabled={isSummarizing || !doc.saved_as}
                    >
                        {isSummarizing
                            ? 'Working...'
                            : doc.summary
                                ? 'Regenerate'
                                : '✦ Summary'}
                    </button>

                    {doc.summary && (
                        <button
                            className="small-icon-button"
                            onClick={() => togglePreview(doc.id)}
                            title="View summary"
                        >
                            {isPreviewVisible ? '⌃' : '⌄'}
                        </button>
                    )}
                </div>

                {doc.error && <p className="file-error">{doc.error}</p>}

                {isPreviewVisible && doc.summary && (
                    <div className="file-summary-preview">
                        <strong>✦ AI Summary</strong>
                        <div>{doc.summary}</div>
                    </div>
                )}
            </article>
        )
    }
    // ===== DOCUMENT STATUS CHART DATA =====
    const documentStatusData = useMemo(() => {
        const processed = documents.filter((doc) => doc.status === 'Ready').length
        const failed = documents.filter((doc) => doc.status === 'Failed').length
        const pending = documents.filter(
            (doc) => doc.status === 'Uploaded' || doc.status === 'Processing'
        ).length

        return [
            { status: 'Uploaded', count: documents.length, color: '#8B5CF6' },
            { status: 'Processed', count: processed, color: '#10B981' },
            { status: 'Failed', count: failed, color: '#EF4444' },
            { status: 'Pending', count: pending, color: '#F59E0B' }
        ]
    }, [documents])

    function renderDashboard() {
        return (
            <>
                <section className="page-heading">
                    <div className='welcome-with-logo'>
                        <span className="eyebrow">YOUR WORKSPACE</span>
                        <h1>Good evening, Admin <span><img
                            src="ai_logo.jpg"
                            alt="Brand Logo"
                            className="brand-logo"
                        /></span></h1>
                        <p>Your company documents and AI knowledge, all in one place.</p>
                    </div>
                    <button className="primary-button" onClick={openFilePicker}>
                        ＋ Upload files
                    </button>
                </section>


                <section className="overview-stats">

                    <div
                        className="overview-stat"
                        role="button"
                        tabIndex={0}
                        style={{ cursor: 'pointer' }}
                        onClick={() => showPage('My Files')}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') showPage('My Files')
                        }}
                    >
                        <span className="overview-stat-icon purple">▤</span>
                        <small>Total documents</small>
                        <strong>{documents.length}</strong>
                        <span className="stat-foot">Click to view all files →</span>
                    </div>

                    <div
                        className="overview-stat"
                        role="button"
                        tabIndex={0}
                        style={{ cursor: 'pointer' }}
                        onClick={() => showPage('Auto manage')}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') showPage('Auto manage')
                        }}
                    >
                        <span className="overview-stat-icon green">✓</span>
                        <small>Processed documents</small>
                        <strong>{readyCount}</strong>
                        <span className="stat-foot">Click to manage summaries →</span>
                    </div>

                    <div
                        className="overview-stat"
                        role="button"
                        tabIndex={0}
                        style={{ cursor: 'pointer' }}
                        onClick={() => showPage('Auto manage')}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') showPage('Auto manage')
                        }}
                    >
                        <span className="overview-stat-icon orange">◷</span>
                        <small>Awaiting processing</small>
                        <strong>
                            {documents.filter((doc) =>
                                doc.status === 'Uploaded' || doc.status === 'Failed'
                            ).length}
                        </strong>
                        <span className="stat-foot">Click to process documents →</span>
                    </div>

                    <div
                        className="overview-stat"
                        role="button"
                        tabIndex={0}
                        style={{ cursor: 'pointer' }}
                        onClick={() => showPage('Auto manage')}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') showPage('Auto manage')
                        }}
                    >
                        <span className="overview-stat-icon blue">✦</span>
                        <small>AI summaries</small>
                        <strong>{readyCount}</strong>
                        <span className="stat-foot">Click to view summaries →</span>
                    </div>

                </section>



                <section className="analytics-grid">
                    <div className="analytics-card">
                        <div className="analytics-card-heading">
                            <h3>Document Status Overview</h3>
                            <p>Live count of uploaded, processed, failed and pending documents</p>
                        </div>

                        <div className="status-chart" role="img" aria-label="Document counts by status">
                            {documentStatusData.map((entry) => {
                                const maximum = Math.max(...documentStatusData.map((item) => item.count), 1)
                                const barWidth = entry.count === 0 ? 0 : Math.max((entry.count / maximum) * 100, 2)

                                return (
                                    <div className="status-chart-row" key={entry.status}>
                                        <div className="status-chart-label">
                                            <span className="status-chart-dot" style={{ backgroundColor: entry.color }} />
                                            <span>{entry.status}</span>
                                        </div>
                                        <div className="status-chart-track">
                                            <div
                                                className="status-chart-bar"
                                                style={{ width: `${barWidth}%`, backgroundColor: entry.color }}
                                            />
                                        </div>
                                        <strong className="status-chart-value">{entry.count}</strong>
                                    </div>
                                )
                            })}
                        </div>

                        <div className="chart-status-note">
                            Uploaded is the total number of documents. Processed, Failed and Pending
                            show the current status of those documents.
                        </div>
                    </div>
                </section>


                <section className="dashboard-lower-grid">
                    <div className="workspace-panel">
                        <div className="panel-heading">
                            <div>
                                <span className="eyebrow">QUICK ACCESS</span>
                                <h2>Manage your workspace</h2>
                            </div>
                        </div>

                        <div className="quick-actions">
                            <button onClick={openFilePicker}>
                                <span className="quick-icon purple">↑</span>
                                <span><strong>Upload documents</strong><small>Add PDF files to your library</small></span>
                                <b>›</b>
                            </button>

                            <button onClick={() => showPage('My Files')}>
                                <span className="quick-icon blue">▤</span>
                                <span><strong>Browse documents</strong><small>View and manage uploaded PDFs</small></span>
                                <b>›</b>
                            </button>

                            <button onClick={() => showPage('Ask AI')}>
                                <span className="quick-icon green">✦</span>
                                <span><strong>Ask your documents</strong><small>Open the admin AI chat workspace</small></span>
                                <b>›</b>
                            </button>

                            <button onClick={() => showPage('Activity & Logs')}>
                                <span className="quick-icon orange">◷</span>
                                <span><strong>View user activity</strong><small>Review questions and activity logs</small></span>
                                <b>›</b>
                            </button>
                        </div>
                    </div>

                    <div className="workspace-panel system-panel">
                        <span className="eyebrow">LOCAL ENVIRONMENT</span>
                        <h2>AI System Status</h2>
                        <div className="system-online">
                            <span></span> Backend connection configured
                        </div>
                        <div className="system-detail">
                            <span>Backend</span><strong>FastAPI</strong>
                        </div>
                        <div className="system-detail">
                            <span>Language model</span><strong>Ollama · llama3.2:3b</strong>
                        </div>
                        <div className="system-detail">
                            <span>PDF processing</span><strong>PyPDF + LangChain</strong>
                        </div>
                        <div className="system-detail">
                            <span>Vector database</span><strong>Next integration step</strong>
                        </div>
                    </div>
                </section>

                <section className="workspace-panel recent-panel">
                    <div className="panel-heading">
                        <div>
                            <span className="eyebrow">YOUR LIBRARY</span>
                            <h2>Recently uploaded</h2>
                        </div>

                        <button
                            className="text-button"
                            onClick={() => showPage('My Files')}
                        >
                            View all →
                        </button>
                    </div>

                    {isLoadingDocuments ? (
                        <div className="empty-state compact-empty">
                            <div className="empty-symbol">⏳</div>
                            <h3>Loading documents...</h3>
                            <p>Please wait while your document library loads.</p>
                        </div>
                    ) : documents.length === 0 ? (
                        <div className="empty-state compact-empty">
                            <div className="empty-symbol">▤</div>
                            <h3>No documents uploaded yet</h3>
                            <p>
                                Upload your first document to start building
                                your knowledge library.
                            </p>

                            <button
                                className="primary-button"
                                onClick={openFilePicker}
                            >
                                Upload files
                            </button>
                        </div>
                    ) : (
                        <div className="recent-file-list">
                            {documents.slice(0, 4).map((doc) => (
                                <div className="recent-file" key={doc.id}>
                                    <span className="recent-pdf">
                                        {doc.name.split('.').pop().toUpperCase()}
                                    </span>

                                    <div>
                                        <strong>{doc.name}</strong>
                                        <small>
                                            {doc.size} · {doc.status}
                                        </small>
                                    </div>

                                    <button onClick={() => showPage('My Files')}>
                                        Open →
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </section>
            </>
        )
    }

    function renderDocuments() {
        return (
            <>
                <section className="page-heading">
                    <div>
                        <span className="eyebrow">FILE MANAGEMENT</span>
                        <h1>My Files</h1>
                        <p>Upload, organize and process your company PDF documents.</p>
                    </div>
                    <button className="primary-button" onClick={openFilePicker}>
                        ＋ Upload files
                    </button>
                </section>

                <section className="file-manager-layout">
                    <div className="upload-panel">
                        <div className="panel-heading">
                            <div><span className="eyebrow">ADD TO LIBRARY</span><h2>Upload file</h2></div>
                        </div>

                        <button
                            className={`drop-zone ${isUploading ? 'uploading' : ''}`}
                            onClick={openFilePicker}
                            disabled={isUploading}
                        >
                            <span className="drop-icon">↑</span>
                            <strong>{isUploading ? 'Uploading...' : 'Drag or upload your files'}</strong>
                            <small>Choose PDF documents from your computer</small>
                            <span className="drop-browse">Browse files</span>
                            <small className="drop-format">PDF format supported</small>
                        </button>

                        <div className="upload-panel-note">
                            <span>ⓘ</span>
                            Your documents are stored locally on your server.
                        </div>
                    </div>

                    <div className="files-area">
                        <div className="files-area-heading">
                            <div>
                                <span className="eyebrow">YOUR KNOWLEDGE BASE</span>
                                <h2>All documents <span>{documents.length}</span></h2>
                            </div>

                            <div className="document-search">
                                <span>⌕</span>
                                <input
                                    placeholder="Search files..."
                                    value={searchTerm}
                                    onChange={(event) => setSearchTerm(event.target.value)}
                                />
                            </div>
                            <div className="document-date-panel">
                                <div className="document-date-panel-heading">
                                    <strong>Filter by Date</strong>
                                    <span>Choose upload date range</span>
                                </div>

                                <div className="document-date-filters">
                                    <label>
                                        <span>From Date</span>
                                        <input
                                            type="date"
                                            value={fromDate}
                                            onChange={(event) => setFromDate(event.target.value)}
                                            max={toDate || undefined}
                                        />
                                    </label>

                                    <label>
                                        <span>To Date</span>
                                        <input
                                            type="date"
                                            value={toDate}
                                            onChange={(event) => setToDate(event.target.value)}
                                            min={fromDate || undefined}
                                        />
                                    </label>

                                    {(fromDate || toDate) && (
                                        <button
                                            type="button"
                                            className="date-filter-clear"
                                            onClick={() => {
                                                setFromDate('')
                                                setToDate('')
                                            }}
                                        >
                                            Clear
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>

                        {filteredDocuments.length === 0 ? (
                            <div className="empty-state">
                                <div className="empty-symbol">▤</div>
                                <h3>{searchTerm ? 'No matching files' : 'Your folder is empty'}</h3>
                                <p>{searchTerm ? 'Try another search.' : 'Upload PDF documents to see them here.'}</p>
                                {!searchTerm && <button className="primary-button" onClick={openFilePicker}>＋ Upload PDF</button>}
                            </div>
                        ) : (
                            <div className="file-grid">
                                {filteredDocuments.map(renderDocumentCard)}
                            </div>
                        )}
                    </div>
                </section>
            </>
        )
    }

    function renderAutoManage() {
        return (
            <>
                <section className="page-heading">
                    <div>
                        <span className="eyebrow">AI DOCUMENT PROCESSING</span>
                        <h1>Auto manage</h1>
                        <p>Generate AI summaries and prepare documents for your knowledge base.</p>
                    </div>
                </section>

                <section className="workspace-panel">
                    <div className="panel-heading">
                        <div><span className="eyebrow">DOCUMENT PROCESSING</span><h2>Summary workspace</h2></div>
                    </div>

                    {documents.length === 0 ? (
                        <div className="empty-state">
                            <div className="empty-symbol">✦</div>
                            <h3>No documents to process</h3>
                            <p>Upload PDF files first. They will appear here for AI summarization.</p>
                            <button className="primary-button" onClick={openFilePicker}>＋ Upload documents</button>
                        </div>
                    ) : (
                        <div className="manage-list">
                            {documents.map((doc) => (
                                <div className="manage-row" key={doc.id}>
                                    <span className="recent-pdf">PDF</span>
                                    <div className="manage-file-info">
                                        <strong>{doc.name}</strong>
                                        <small>{doc.size} · {doc.status}</small>
                                    </div>
                                    <button
                                        className="primary-button"
                                        onClick={() => handleGenerateSummary(doc)}
                                        disabled={summarizingIds.includes(doc.id)}
                                    >
                                        {summarizingIds.includes(doc.id) ? 'Processing...' : doc.summary ? 'Regenerate' : '✦ Generate summary'}
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </section>
            </>
        )
    }

  
function renderAskAI() {
    return (
        <section className="admin-chat-layout">

            {/* ADMIN CHAT HISTORY SIDEBAR */}
            <aside className="admin-chat-sidebar">

                <div className="admin-chat-brand">
                    <div className="admin-chat-logo">✦</div>
                    <div>
                        <strong>Local AI</strong>
                        <small>ADMIN WORKSPACE</small>
                    </div>
                </div>

                <button
                    className="admin-new-chat-button"
                    onClick={() => setActiveChatId(null)}
                >
                    <span>＋</span>
                    New Chat
                </button>

                <div className="admin-history-heading">
                    <span>YOUR HISTORY</span>
                    <span>{adminChatHistory.length}</span>
                </div>

                <div className="admin-chat-history-list">
                    {adminChatHistory.length === 0 ? (
                        <div className="admin-history-empty">
                            <span>◷</span>
                            <p>No conversations yet</p>
                            <small>Your questions will appear here.</small>
                        </div>
                    ) : (
                        adminChatHistory.map((chat) => (
                            <div
                                className={`admin-history-item ${
                                    activeChatId === chat.id ? 'selected' : ''
                                }`}
                                key={chat.id}
                            >
                                <button
                                    className="admin-history-item-main"
                                    onClick={() => setActiveChatId(chat.id)}
                                    title={chat.title}
                                >
                                    <span>◷</span>
                                    <span>{chat.title}</span>
                                </button>

                                <button
                                    className="admin-history-delete"
                                    title="Delete conversation"
                                    onClick={() => {
                                        setAdminChatHistory(previous =>
                                            previous.filter(item => item.id !== chat.id)
                                        )

                                        if (activeChatId === chat.id) {
                                            setActiveChatId(null)
                                        }
                                    }}
                                >
                                    ×
                                </button>
                            </div>
                        ))
                    )}
                </div>

                <div className="admin-chat-sidebar-bottom">
                    <span className="online-dot"></span>
                    <div>
                        <strong>Local AI</strong>
                        <small>Private AI workspace</small>
                    </div>
                </div>

            </aside>

            {/* SHARED EMPLOYEE + ADMIN CHAT */}
            <section className="admin-shared-chat">
                <SharedChat
                    userName="Admin"
                    userRole="Admin"
                    history={adminChatHistory}
                    setHistory={setAdminChatHistory}
                    activeChatId={activeChatId}
                    setActiveChatId={setActiveChatId}
                    historyKey="local_ai_admin_chat_history"
                />
            </section>

        </section>
    )
}


    function renderActivity() {
        return (
            <>
                <section className="page-heading">
                    <div>
                        <span className="eyebrow">MONITORING</span>
                        <h1>Activity & Logs</h1>
                        <p>Review employee questions and AI-generated answers.</p>
                    </div>

                    <button
                        className="primary-button"
                        onClick={loadActivities}
                        disabled={isLoadingActivity}
                    >
                        {isLoadingActivity ? 'Refreshing...' : '↻ Refresh'}
                    </button>
                </section>

                <section className="workspace-panel">

                    <div className="panel-heading">
                        <div>
                            <span className="eyebrow">USER MONITORING</span>
                            <h2>Question history ({activities.length})</h2>
                            <div className="document-date-filters activity-date-filters">
                                <label>
                                    <span>From Date</span>
                                    <input
                                        type="date"
                                        value={activityFromDate}
                                        onChange={(e) => setActivityFromDate(e.target.value)}
                                        max={activityToDate || undefined}
                                    />
                                </label>

                                <label>
                                    <span>To Date</span>
                                    <input
                                        type="date"
                                        value={activityToDate}
                                        onChange={(e) => setActivityToDate(e.target.value)}
                                        min={activityFromDate || undefined}
                                    />
                                </label>

                                {(activityFromDate || activityToDate) && (
                                    <button
                                        className="date-filter-clear"
                                        onClick={() => {
                                            setActivityFromDate('')
                                            setActivityToDate('')
                                        }}
                                    >
                                        Clear
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>

                    {isLoadingActivity ? (

                        <div className="empty-state">
                            <h3>Loading activities...</h3>
                        </div>

                    ) : filteredActivities.length === 0 ? (

                        <div className="empty-state">
                            <div className="empty-symbol">◷</div>
                            <h3>No activity found</h3>
                            <p>Employee and Admin questions will appear here.</p>
                        </div>

                    ) : (

                        <div className="activity-list">

                            {filteredActivities.map((activity) => (

                                <article
                                    className="activity-card"
                                    key={activity.id}
                                >

                                    <div className="activity-card-header">
                                        <strong>
                                            {activity.user_name || 'Employee'}
                                        </strong>

                                        <small>
                                            {activity.created_at
                                                ? new Date(activity.created_at).toLocaleString()
                                                : ''}
                                        </small>
                                    </div>

                                    <div className="activity-question">
                                        <strong>Question:</strong>
                                        <p>{activity.question}</p>
                                    </div>

                                    <div className="activity-answer">
                                        <strong>AI Answer:</strong>
                                        <p>{activity.answer}</p>
                                    </div>

                                </article>

                            ))}

                        </div>

                    )}

                </section>
            </>
        )
    }


    function renderTeam() {
        return (
            <>
                <section className="page-heading">
                    <div>
                        <span className="eyebrow">ACCESS MANAGEMENT</span>
                        <h1>Team & Members</h1>
                        <p>Review employee registration requests and manage access.</p>
                    </div>

                    <button
                        className="primary-button"
                        onClick={loadEmployeeRequests}
                        disabled={isLoadingEmployees}
                    >
                        {isLoadingEmployees ? 'Loading...' : '↻ Refresh'}
                    </button>
                </section>

                <section className="workspace-panel">
                    <div className="panel-heading">
                        <div>
                            <span className="eyebrow">EMPLOYEE APPROVAL</span>
                            <h2>
                                Pending Requests ({pendingEmployees.length})
                            </h2>
                        </div>
                    </div>

                    {employeeRequestError && (
                        <div className="upload-notice error">
                            {employeeRequestError}
                        </div>
                    )}

                    {isLoadingEmployees ? (
                        <div className="empty-state">
                            <h3>Loading employee requests...</h3>
                        </div>
                    ) : pendingEmployees.length === 0 ? (
                        <div className="empty-state">
                            <div className="empty-symbol">✓</div>
                            <h3>No pending requests</h3>
                            <p>New employee registration requests will appear here.</p>
                        </div>
                    ) : (
                        <div className="activity-list">
                            {pendingEmployees.map((employee) => (
                                <article className="activity-card" key={employee.id}>
                                    <div className="activity-card-header">
                                        <strong>{employee.name}</strong>
                                        <small>
                                            {employee.created_at
                                                ? new Date(employee.created_at).toLocaleString()
                                                : 'Registration date unavailable'}
                                        </small>
                                    </div>

                                    <div className="activity-question">
                                        <strong>Email Address:</strong>
                                        <p>{employee.email}</p>
                                    </div>

                                    <div className="activity-answer">
                                        <strong>Account Status:</strong>
                                        <p>Waiting for Admin Approval</p>
                                    </div>

                                    <div style={{
                                        display: 'flex',
                                        gap: '12px',
                                        marginTop: '16px',
                                        flexWrap: 'wrap'
                                    }}>
                                        <button
                                            className="primary-button"
                                            disabled={processingEmployee === employee.id}
                                            onClick={() => updateEmployeeStatus(employee.id, 'approve')}
                                        >
                                            {processingEmployee === employee.id
                                                ? 'Processing...'
                                                : '✓ Approve'}
                                        </button>

                                        <button
                                            className="small-outline-button"
                                            disabled={processingEmployee === employee.id}
                                            onClick={() => {
                                                if (window.confirm(
                                                    `Are you sure you want to reject ${employee.name}?`
                                                )) {
                                                    updateEmployeeStatus(employee.id, 'reject')
                                                }
                                            }}
                                        >
                                            ✕ Reject
                                        </button>
                                    </div>
                                </article>
                            ))}
                        </div>
                    )}
                </section>
            </>
        )
    }


    function renderSettings() {
        return (
            <>
                <section className="page-heading">
                    <div>
                        <span className="eyebrow">PREFERENCES</span>
                        <h1>Settings</h1>
                        <p>Customize your workspace appearance.</p>
                    </div>
                </section>

                <section className="workspace-panel settings-panel">
                    <div className="panel-heading">
                        <div><span className="eyebrow">APPEARANCE</span><h2>Theme preferences</h2></div>
                    </div>

                    <div className="theme-setting-row">
                        <div>
                            <strong>Dark mode</strong>
                            <small>Choose the appearance of your admin workspace.</small>
                        </div>
                        <button
                            className={`theme-switch ${theme === 'dark' ? 'on' : ''}`}
                            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                            aria-label="Toggle theme"
                        >
                            <span></span>
                        </button>
                    </div>

                    <div className="theme-choice-row">
                        <button
                            className={`theme-choice ${theme === 'dark' ? 'selected' : ''}`}
                            onClick={() => setTheme('dark')}
                        >
                            <span className="theme-preview dark-preview">◐</span>
                            <strong>Dark</strong>
                            <small>Dark workspace</small>
                        </button>
                        <button
                            className={`theme-choice ${theme === 'light' ? 'selected' : ''}`}
                            onClick={() => setTheme('light')}
                        >
                            <span className="theme-preview light-preview">☼</span>
                            <strong>Light</strong>
                            <small>Bright workspace</small>
                        </button>
                    </div>
                </section>
            </>
        )
    }

    const pageContent = {
        Dashboard: renderDashboard,
        'My Files': renderDocuments,
        'Auto manage': renderAutoManage,
        'Ask AI': renderAskAI,
        'Activity & Logs': renderActivity,
        'Team & Members': renderTeam,
        Settings: renderSettings
    }
    const mainMenuItems = [
        ['Dashboard', '⌂'],
        ['My Files', '▤'],
        ['Auto manage', '✦'],
        ['Ask AI', '◈'],
        ['Activity & Logs', '◷']
    ]

    const managementItems = [
        ['Team & Members', '♙'],
        ['Usage analytics', '▥'],
        ['Permissions', '⚙']
    ]

    const filteredMainItems = mainMenuItems.filter(([page]) =>
        page.toLowerCase().includes(sidebarSearch.toLowerCase())
    )

    const filteredManagementItems = managementItems.filter(([page]) =>
        page.toLowerCase().includes(sidebarSearch.toLowerCase())
    )

    return (
        <div className={`admin-dashboard ${theme === 'light' ? 'light-theme' : 'dark-theme'} ${!isSidebarVisible ? 'sidebar-collapsed' : ''}`}>

            <aside className={`admin-sidebar ${isSidebarVisible ? 'mobile-sidebar-open' : 'mobile-sidebar-closed'}`}>
                <div className="admin-brand">
                    <img
                        src="ai_logo.jpg"
                        alt="Brand Logo"
                        className="brand-logo"
                    />
                    <div><strong>Local AI</strong><small>KNOWLEDGE HUB</small></div>
                </div>

                <div className="sidebar-search">
                    <span>⌕</span>
                    <input
                        type="text"
                        placeholder="Search menu..."
                        value={sidebarSearch}
                        onChange={(e) => setSidebarSearch(e.target.value)}
                    />
                    {sidebarSearch && (
                        <button
                            type="button"
                            onClick={() => setSidebarSearch('')}
                            title="Clear search"
                        >
                            ×
                        </button>
                    )}
                </div>

                <div className="sidebar-label">MAIN MENU</div>

                <nav className="sidebar-nav">
                    {filteredMainItems.map(([page, icon]) => (
                        <button
                            key={page}
                            className={`sidebar-link ${activePage === page ? 'active' : ''}`}
                            onClick={() => showPage(page)}
                        >
                            <span className="sidebar-link-icon">{icon}</span>
                            {page}
                            {page === 'My Files' && <small>{documents.length}</small>}
                        </button>
                    ))}
                </nav>

                <div className="sidebar-label management-label">MANAGEMENT</div>

                <nav className="sidebar-nav">
                    {filteredManagementItems.map(([page, icon]) => (
                        <button
                            key={page}
                            className={`sidebar-link ${activePage === (page === 'Usage analytics' ? 'Activity & Logs' :
                                page === 'Permissions' ? 'Settings' : page)
                                ? 'active'
                                : ''
                                }`}
                            onClick={() =>
                                showPage(
                                    page === 'Usage analytics'
                                        ? 'Activity & Logs'
                                        : page === 'Permissions'
                                            ? 'Settings'
                                            : page
                                )
                            }
                        >
                            <span className="sidebar-link-icon">{icon}</span>
                            {page}
                        </button>
                    ))}

                    {filteredMainItems.length === 0 && filteredManagementItems.length === 0 && (
                        <p className="sidebar-no-results">No matching menu found.</p>
                    )}
                </nav>

                <div className="sidebar-spacer"></div>

                <div className="storage-card">
                    <strong>Workspace storage</strong>
                    <small>Local document library</small>
                    <div className="storage-track"><span style={{ width: `${Math.min(documents.length * 5, 100)}%` }}></span></div>
                    <div className="storage-caption">{documents.length} documents in this session</div>
                </div>

                <button className="sidebar-bottom-link" onClick={() => showPage('Settings')}>
                    ⚙ Settings
                </button>

                <button
                    className="sidebar-bottom-link theme-toggle-link"
                    onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                >
                    {theme === 'dark' ? '☼ Light mode' : '◐ Dark mode'}
                    <span className={`mini-switch ${theme === 'dark' ? 'enabled' : ''}`}><i></i></span>
                </button>
                <button
                    className="sidebar-bottom-link"
                    onClick={handleLogout}
                    style={{ color: '#ff6b6b', marginTop: '8px' }}
                >
                    ↪ Logout
                </button>
            </aside>
            {isSidebarVisible && (
                <div
                    className="sidebar-mobile-overlay"
                    onClick={() => setIsSidebarVisible(false)}
                />
            )}

            <main className="admin-main">
                <header className="admin-topbar">
                    <div className="topbar-left">
                        <button
                            className="sidebar-toggle-button"
                            onClick={() => setIsSidebarVisible(!isSidebarVisible)}
                            title="Toggle Sidebar"
                        >
                            ☰
                        </button>

                        <div className="topbar-page-name">
                            <span>✦</span>
                            {activePage}
                        </div>
                    </div>
                    <div className="topbar-actions">
                        <div className="topbar-system"><i></i> Local AI</div>
                        <button className="topbar-icon" title="Help">?</button>
                        <button className="topbar-icon" title="Notifications">♧</button>
                        <div className="admin-profile-wrapper">

                            <button
                                className="admin-user"
                                onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
                            >
                                {profilePhoto ? (
                                    <img
                                        src={profilePhoto}
                                        alt="Admin Profile"
                                        className="user-avatar profile-photo"
                                    />
                                ) : (
                                    <span className="user-avatar">A</span>
                                )}

                                <strong>Admin</strong>
                                <span>⌄</span>
                            </button>

                            {isProfileMenuOpen && (
                                <div className="profile-menu">

                                    <button
                                        onClick={() => {
                                            profilePhotoInputRef.current?.click()
                                            setIsProfileMenuOpen(false)
                                        }}
                                    >
                                        Upload Profile Photo
                                    </button>

                                    {profilePhoto && (
                                        <button
                                            onClick={() => {
                                                localStorage.removeItem('admin_profile_photo')
                                                setProfilePhoto('')
                                                setIsProfileMenuOpen(false)
                                            }}
                                        >
                                            Remove Profile Photo
                                        </button>
                                    )}

                                    <button
                                        onClick={() => {
                                            setIsProfileMenuOpen(false)
                                            handleLogout()
                                        }}
                                    >
                                        Logout
                                    </button>

                                </div>
                            )}

                        </div>
                    </div>
                </header>

                <div className="admin-page-content">
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".pdf,application/pdf"
                        multiple
                        className="hidden-file-input"
                        onChange={handleFileChange}
                        disabled={isUploading}
                    />
                    <input
                        ref={profilePhotoInputRef}
                        type="file"
                        accept="image/*"
                        hidden
                        onChange={handleProfilePhotoChange}
                    />

                    {uploadMessage && (
                        <div className={`upload-notice ${uploadError ? 'error' : ''}`}>
                            <span>{uploadError ? '!' : '✓'}</span>
                            {uploadMessage}
                            <button onClick={() => setUploadMessage('')}>×</button>
                        </div>
                    )}

                    {pageContent[activePage]?.()}
                </div>
            </main>
        </div>
    )
}

export default AdminDashboard