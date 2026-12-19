
import { useEffect, useMemo, useState } from 'react'
import SharedChat from './SharedChat'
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

  const [history, setHistory] = useState(() => {
    try {
      const savedHistory = JSON.parse(
        localStorage.getItem(HISTORY_KEY) || '[]'
      )
      return Array.isArray(savedHistory) ? savedHistory : []
    } catch {
      return []
    }
  })

  const [activeChatId, setActiveChatId] = useState(null)
  const [profileOpen, setProfileOpen] = useState(false)
  const [showSidebar, setShowSidebar] = useState(true)

  const [theme, setTheme] = useState(
    () => localStorage.getItem(THEME_KEY) || 'dark'
  )

  useEffect(() => {
    setUserName(getLoggedInUser())
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history))
    } catch (error) {
      console.error('Could not save chat history:', error)
    }
  }, [history])

  useEffect(() => {
    localStorage.setItem(THEME_KEY, theme)
  }, [theme])

  const activeChat = useMemo(
    () => history.find((chat) => chat.id === activeChatId) || null,
    [history, activeChatId]
  )

  function updateHistory(updater) {
    setHistory((previous) => {
      const nextHistory = updater(previous)

      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(nextHistory))
      } catch (error) {
        console.error('Could not persist chat history:', error)
      }

      return nextHistory
    })
  }

  function createNewChat() {
    setActiveChatId(null)
    setProfileOpen(false)
  }

  function openChat(chatId) {
    setActiveChatId(chatId)
    setProfileOpen(false)
  }

  function deleteChat(chatId) {
    const confirmed = window.confirm(
      'Are you sure you want to delete this conversation?'
    )

    if (!confirmed) return

    updateHistory((previous) =>
      previous.filter((chat) => chat.id !== chatId)
    )

    if (activeChatId === chatId) {
      setActiveChatId(null)
    }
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
                  className={`history-item ${
                    activeChatId === chat.id ? 'selected' : ''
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

        {/* SHARED CHAT WORKSPACE */}
        <SharedChat
          userName={userName}
          userRole="Employee"
          history={history}
          setHistory={setHistory}
          activeChatId={activeChatId}
          setActiveChatId={setActiveChatId}
          historyKey={HISTORY_KEY}
        />
      </main>
    </div>
  )
}

export default App
