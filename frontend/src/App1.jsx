
import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

const HISTORY_KEY = 'local_ai_chat_history'
const THEME_KEY = 'local_ai_user_theme'

function getLoggedInUser() {
  const possibleNames = [
    localStorage.getItem('userName'),
    localStorage.getItem('name'),
    localStorage.getItem('username')
  ]

  for (const name of possibleNames) {
    if (name && name.trim()) return name
  }

  try {
    const user = JSON.parse(localStorage.getItem('user') || '{}')
    if (user.name) return user.name
    if (user.username) return user.username
    if (user.email) return user.email
  } catch {
    // Invalid user data: use default name.
  }

  return 'User'
}

function App({ onLogout }) {
  const [userName, setUserName] = useState('User')
  const [history, setHistory] = useState([])
  const [activeChatId, setActiveChatId] = useState(null)

  const [question, setQuestion] = useState('')
  const [isScanning, setIsScanning] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)

  // Upload and voice input controls.
  const [isUploading, setIsUploading] = useState(false)
  const [uploadMessage, setUploadMessage] = useState('')
  const [isListening, setIsListening] = useState(false)
  const [speechLanguage, setSpeechLanguage] = useState('bn-IN')
  const fileInputRef = useRef(null)
  const recognitionRef = useRef(null)

  const [showSidebar, setShowSidebar] = useState(true)

  const [theme, setTheme] = useState(
    () => localStorage.getItem(THEME_KEY) || 'dark'
  )

  // Load user name and saved chat history.
  useEffect(() => {
    setUserName(getLoggedInUser())

    try {
      const savedHistory = JSON.parse(
        localStorage.getItem(HISTORY_KEY) || '[]'
      )

      if (Array.isArray(savedHistory)) {
        setHistory(savedHistory)
      }
    } catch {
      setHistory([])
    }
  }, [])

  // Save chat history whenever it changes.
  useEffect(() => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history))
  }, [history])

  // Save selected theme.
  useEffect(() => {
    localStorage.setItem(THEME_KEY, theme)
  }, [theme])

  const activeChat = useMemo(
    () => history.find((chat) => chat.id === activeChatId) || null,
    [history, activeChatId]
  )

  function createNewChat() {
    setActiveChatId(null)
    setQuestion('')
    setProfileOpen(false)
  }

  function openChat(chatId) {
    setActiveChatId(chatId)
    setQuestion('')
    setProfileOpen(false)
  }

  function deleteChat(chatId) {
    const confirmed = window.confirm(
      'Are you sure you want to delete this conversation?'
    )

    if (!confirmed) return

    setHistory((previous) =>
      previous.filter((chat) => chat.id !== chatId)
    )

    if (activeChatId === chatId) {
      setActiveChatId(null)
    }
  }

  async function handleAskQuestion(event) {
    event.preventDefault()

    const trimmedQuestion = question.trim()

    if (!trimmedQuestion) return

    if (isScanning) return

    const chatId = activeChatId || crypto.randomUUID()
    const now = new Date().toISOString()

    const userMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: trimmedQuestion,
      createdAt: now
    }

    const existingChat = history.find(
      (chat) => chat.id === chatId
    )

    const updatedChat = existingChat
      ? {
        ...existingChat,
        title:
          existingChat.messages.length === 0
            ? trimmedQuestion.slice(0, 45)
            : existingChat.title,
        updatedAt: now,
        messages: [...existingChat.messages, userMessage]
      }
      : {
        id: chatId,
        title: trimmedQuestion.slice(0, 45),
        updatedAt: now,
        messages: [userMessage]
      }

    setHistory((previous) => {
      const alreadyExists = previous.some(
        (chat) => chat.id === chatId
      )

      if (alreadyExists) {
        return previous.map((chat) =>
          chat.id === chatId ? updatedChat : chat
        )
      }

      return [updatedChat, ...previous]
    })

    setActiveChatId(chatId)
    setQuestion('')
    setIsScanning(true)

    try {
      const response = await fetch('http://127.0.0.1:8000/ask', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          question: trimmedQuestion,
          user_name: userName
        })
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.detail || 'Could not generate an answer.'
        )
      }

      if (!data.answer) {
        throw new Error('The backend did not return an answer.')
      }

      addAssistantMessage(chatId, data.answer)

    } catch (error) {
      addAssistantMessage(
        chatId,
        `Unable to get an AI answer: ${error.message}`
      )
    } finally {
      setIsScanning(false)
    }
  }

  async function handleUploadFiles(event) {
    const selectedFiles = Array.from(event.target.files || [])

    if (selectedFiles.length === 0) return

    const allowedExtensions = ['.pdf', '.docx', '.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tif', '.tiff']
    const validFiles = selectedFiles.filter((file) => {
      const lowerName = file.name.toLowerCase()
      return allowedExtensions.some((extension) => lowerName.endsWith(extension))
    })

    if (validFiles.length !== selectedFiles.length) {
      setUploadMessage('Only PDF, DOCX and image files are supported.')
    } else {
      setUploadMessage('')
    }

    if (validFiles.length === 0) {
      event.target.value = ''
      return
    }

    const formData = new FormData()
    validFiles.forEach((file) => formData.append('files', file))

    setIsUploading(true)
    setUploadMessage(`Uploading and reading ${validFiles.length} file(s)...`)

    try {
      const response = await fetch('http://127.0.0.1:8000/upload', {
        method: 'POST',
        body: formData
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'File upload failed.')
      }

      const successful = Number(data.successful_files ?? 0)
      const failed = Number(data.failed_files ?? 0)
      let message = `${successful} file(s) uploaded and added to the medical knowledge base.`

      if (failed > 0) {
        message += ` ${failed} file(s) could not be processed.`
      }

      if (selectedFiles.length !== validFiles.length) {
        message += ' Unsupported file types were skipped.'
      }

      setUploadMessage(message)
    } catch (error) {
      setUploadMessage(`Upload failed: ${error.message}`)
    } finally {
      setIsUploading(false)
      event.target.value = ''
    }
  }

  function handleVoiceInput() {
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop()
      return
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition

    if (!SpeechRecognition) {
      setUploadMessage('Voice input is not supported in this browser. Please use the latest Google Chrome or type your question.')
      return
    }

    const recognition = new SpeechRecognition()
    recognition.lang = speechLanguage
    recognition.continuous = false
    recognition.interimResults = false
    recognition.maxAlternatives = 1

    recognition.onstart = () => {
      setIsListening(true)
      setUploadMessage('Listening... Please speak clearly.')
    }

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim()

      if (transcript) {
        setQuestion((previous) => `${previous}${previous ? ' ' : ''}${transcript}`)
        setUploadMessage('Voice converted to text. Check the text, then press Send.')
      }
    }

    recognition.onerror = (event) => {
      setUploadMessage(`Voice input error: ${event.error || 'Please try again.'}`)
      setIsListening(false)
    }

    recognition.onend = () => {
      setIsListening(false)
      recognitionRef.current = null
    }

    recognitionRef.current = recognition

    try {
      recognition.start()
    } catch (error) {
      setIsListening(false)
      setUploadMessage('Could not start the microphone. Please check browser microphone permission.')
    }
  }

  function addAssistantMessage(chatId, answer) {
    const assistantMessage = {
      id: crypto.randomUUID(),
      role: 'assistant',
      content: answer,
      createdAt: new Date().toISOString()
    }

    setHistory((previous) =>
      previous.map((chat) =>
        chat.id === chatId
          ? {
            ...chat,
            updatedAt: new Date().toISOString(),
            messages: [...chat.messages, assistantMessage]
          }
          : chat
      )
    )
  }


  function handleLogout() {
    const confirmed = window.confirm('Do you want to log out?')

    if (!confirmed) return

    if (typeof onLogout === 'function') {
      onLogout()
    } else {
      localStorage.removeItem('access_token')
      localStorage.removeItem('user_role')
      window.location.reload()
    }
  }


  const initials = userName
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return (
    <div className={`user-app ${theme === 'light' ? 'light-theme' : 'dark-theme'}`}>
      <button
        className="sidebar-toggle-btn"
        onClick={() => setShowSidebar(!showSidebar)}
      >
        {showSidebar ? '☰ Hide' : '☰ View'}
      </button>
      {/* LEFT SIDEBAR */}
      {showSidebar && (
        <aside className="user-sidebar">

          <div className="user-brand">
            <div className="user-brand-logo">✦</div>

            <div>
              <strong>Local AI</strong>
              <small>DOCUMENT ASSISTANT</small>
            </div>
          </div>

          <button
            className="new-chat-button"
            onClick={createNewChat}
          >
            <span>＋</span>
            New Chat
          </button>

          <div className="history-heading">
            <span>YOUR HISTORY</span>
            <span>{history.length}</span>
          </div>

          <div className="chat-history-list">

            {history.length === 0 ? (
              <div className="history-empty">
                <span>◷</span>
                <p>No conversations yet</p>
                <small>Your questions will appear here.</small>
              </div>
            ) : (
              history.map((chat) => (
                <div
                  className={`history-item ${activeChatId === chat.id ? 'selected' : ''
                    }`}
                  key={chat.id}
                >
                  <button
                    className="history-item-main"
                    onClick={() => openChat(chat.id)}
                    title={chat.title}
                  >
                    <span className="history-chat-icon">◷</span>
                    <span>{chat.title}</span>
                  </button>

                  <button
                    className="history-delete"
                    onClick={() => deleteChat(chat.id)}
                    title="Delete conversation"
                  >
                    ×
                  </button>
                </div>
              ))
            )}

          </div>

          <div className="sidebar-bottom">

            <div className="sidebar-ai-status">
              <span className="online-dot"></span>
              <div>
                <strong>Local AI</strong>
                <small>Private AI workspace</small>
              </div>
            </div>

            <button
              className="sidebar-theme-button"
              onClick={() =>
                setTheme((previous) =>
                  previous === 'dark' ? 'light' : 'dark'
                )
              }
            >
              <span>{theme === 'dark' ? '☀' : '☾'}</span>
              {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
              <span className={`theme-toggle ${theme === 'dark' ? 'on' : ''}`}>
                <i></i>
              </span>
            </button>

          </div>
        </aside>
      )}

      {/* MAIN CONTENT */}
      <main className="user-main">

        {/* TOPBAR */}
        <header className="user-topbar">

          <div className="topbar-left">
            <span className="topbar-indicator"></span>
            <span>AI Workspace</span>
            <span className="topbar-divider">/</span>
            <span className="topbar-current">
              {activeChat ? 'Conversation' : 'New Conversation'}
            </span>
          </div>

          <div className="topbar-right">

            <div className="user-online-status">
              <span></span>
              AI Online
            </div>

            <div className="profile-wrapper">

              <button
                className="profile-button"
                onClick={() => setProfileOpen((previous) => !previous)}
              >
                <span className="profile-avatar">{initials}</span>

                <span className="profile-name">
                  <strong>{userName}</strong>
                  <small>Employee</small>
                </span>

                <span className="profile-arrow">⌄</span>
              </button>

              {profileOpen && (
                <div className="profile-dropdown">

                  <div className="profile-dropdown-user">
                    <span className="profile-avatar">{initials}</span>
                    <div>
                      <strong>{userName}</strong>
                      <small>Logged in user</small>
                    </div>
                  </div>

                  <div className="profile-dropdown-divider"></div>

                  <button onClick={handleLogout}>
                    <span>↪</span>
                    Logout
                  </button>

                </div>
              )}

            </div>
          </div>

        </header>

        {/* CHAT AREA */}
        <section className="chat-page">

          {activeChat ? (
            <div className="conversation-heading">
              <span className="conversation-icon">✦</span>
              <div>
                <h1>{activeChat.title}</h1>
                <p>Your conversation with Local AI</p>
              </div>
            </div>
          ) : (
            <div className="welcome-section">
              <div className="welcome-logo">✦</div>

              <span className="welcome-eyebrow">
                YOUR PRIVATE AI ASSISTANT
              </span>

              <h1>
                Hello, <span>{userName}</span>
              </h1>

              <h2>What would you like to know?</h2>

              <p>
                Ask questions and get answers from your organisation's
                knowledge base.
              </p>
            </div>
          )}

          {/* CHAT MESSAGES */}
          <div className="conversation-messages">

            {activeChat?.messages.map((message) => (
              <div
                className={`message-row ${message.role === 'user' ? 'user-message' : 'ai-message'
                  }`}
                key={message.id}
              >

                <div className="message-avatar">
                  {message.role === 'user' ? initials : '✦'}
                </div>

                <div className="message-body">
                  <div className="message-author">
                    {message.role === 'user' ? userName : 'Local AI'}
                  </div>

                  <div className="message-content">
                    {message.content}
                  </div>
                </div>

              </div>
            ))}

          </div>

          {/* SCANNER ANIMATION */}
          {isScanning && (
            <div className="scanner-section">

              <div className="scanner-heading">
                <span className="scanner-ai-icon">✦</span>
                <div>
                  <strong>Local AI is thinking</strong>
                  <small>Searching for relevant information...</small>
                </div>
              </div>

              <div className="scanner">
                <div className="scanner-lines">
                  <div></div>
                  <div></div>
                  <div></div>
                  <div></div>
                  <div></div>
                </div>

                <div className="scan-beam"></div>
              </div>

              <p className="scanning-text">
                Analysing your question and preparing an answer...
              </p>

            </div>
          )}

          {/* QUESTION INPUT */}
          <div className="chat-input-container">

            <form className="chat-input-box" onSubmit={handleAskQuestion}>

              <textarea
                placeholder="Ask anything about your organisation..."
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === 'Enter' &&
                    !event.shiftKey
                  ) {
                    event.preventDefault()
                    event.currentTarget.form.requestSubmit()
                  }
                }}
                rows={2}
                disabled={isScanning}
              />

              <div className="chat-input-footer">

                <div className="chat-input-tools">
                  <input
                    ref={fileInputRef}
                    className="hidden-file-input"
                    type="file"
                    multiple
                    accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff"
                    onChange={handleUploadFiles}
                  />

                  <button
                    className="input-tool-button upload-tool-button"
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isScanning || isUploading}
                    title="Upload PDF, DOCX or images"
                    aria-label="Upload files"
                  >
                    {isUploading ? '…' : '+'}
                  </button>

                  <button
                    className={`input-tool-button voice-tool-button ${isListening ? 'listening' : ''}`}
                    type="button"
                    onClick={handleVoiceInput}
                    disabled={isScanning || isUploading}
                    title={isListening ? 'Stop listening' : 'Speak your question'}
                    aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
                  >
                    {isListening ? '■' : '🎙'}
                  </button>

                  <select
                    className="voice-language-select"
                    value={speechLanguage}
                    onChange={(event) => setSpeechLanguage(event.target.value)}
                    disabled={isListening || isScanning}
                    aria-label="Voice input language"
                    title="Choose voice language"
                  >
                    <option value="bn-IN">বাংলা</option>
                    <option value="en-IN">English</option>
                    <option value="hi-IN">हिन्दी</option>
                  </select>
                </div>

                <span className="input-hint">
                  <kbd>Enter</kbd> to send · <kbd>Shift + Enter</kbd> for a new line
                </span>

                <button
                  className="send-question-button"
                  type="submit"
                  disabled={!question.trim() || isScanning}
                  title="Send question"
                >
                  {isScanning ? '…' : '↑'}
                </button>

              </div>

            </form>

            {uploadMessage && (
              <p className={`chat-input-status ${uploadMessage.toLowerCase().includes('failed') || uploadMessage.toLowerCase().includes('error') ? 'error' : ''}`} role="status">
                {uploadMessage}
              </p>
            )}

            <p className="chat-footer-note">
              <span>✦</span>
              Powered by your organisation's Local AI knowledge base.
            </p>

          </div>

        </section>

      </main>

    </div>
  )
}

export default App
