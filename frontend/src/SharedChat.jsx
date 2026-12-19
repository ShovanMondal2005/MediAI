
import { useEffect, useRef, useState } from 'react'
import './SharedChat.css'

function SharedChat({
    userName = 'User',
    userRole = 'Employee',
    history = [],
    setHistory,
    activeChatId,
    setActiveChatId,
    historyKey = 'local_ai_chat_history'
}) {
    const [question, setQuestion] = useState('')
    const [attachedFiles, setAttachedFiles] = useState([])
    const [pastedImage, setPastedImage] = useState(null)
    const [pastedImagePreview, setPastedImagePreview] = useState('')
    const [isScanning, setIsScanning] = useState(false)
    const [progress, setProgress] = useState(0)
    const [progressMessage, setProgressMessage] = useState('Starting...')
    const [isUploading, setIsUploading] = useState(false)
    const [uploadMessage, setUploadMessage] = useState('')
    const [isListening, setIsListening] = useState(false)
    const [speechLanguage, setSpeechLanguage] = useState('bn-IN')

    const fileInputRef = useRef(null)
    const recognitionRef = useRef(null)

    const activeChat =
        history.find((chat) => chat.id === activeChatId) || null

    useEffect(() => {
        try {
            localStorage.setItem(historyKey, JSON.stringify(history))
        } catch (error) {
            console.error('Could not save chat history:', error)
        }
    }, [history, historyKey])

    function updateHistory(updater) {
        if (typeof setHistory !== 'function') return

        setHistory((previous) => {
            const nextHistory = updater(previous)

            try {
                localStorage.setItem(historyKey, JSON.stringify(nextHistory))
            } catch (error) {
                console.error('Could not persist chat history:', error)
            }

            return nextHistory
        })
    }

    function addAssistantMessage(chatId, answer) {
        const assistantMessage = {
            id: crypto.randomUUID(),
            role: 'assistant',
            content: answer,
            createdAt: new Date().toISOString()
        }

        updateHistory((previous) =>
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

    async function handleAskQuestion(event) {
        event.preventDefault()

        const trimmedQuestion = question.trim()

        if (!trimmedQuestion || isScanning || isUploading) return

        const chatId = activeChatId || crypto.randomUUID()
        const requestId = crypto.randomUUID()
        const now = new Date().toISOString()

        const attachmentNames = [
            ...attachedFiles.map((file) => file.name),
            ...(pastedImage
                ? [`pasted-image.${pastedImage.type.split('/')[1] || 'png'}`]
                : [])
        ]

        const userMessage = {
            id: crypto.randomUUID(),
            role: 'user',
            content: trimmedQuestion,
            attachments: attachmentNames,
            createdAt: now
        }

        const existingChat = history.find((chat) => chat.id === chatId)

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

        updateHistory((previous) => {
            const alreadyExists = previous.some((chat) => chat.id === chatId)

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
        setProgress(0)
        setProgressMessage('Starting...')
        setUploadMessage('')

        let progressInterval = null

        try {
            const formData = new FormData()

            formData.append('question', trimmedQuestion)
            formData.append('user_name', userName)
            formData.append('request_id', requestId)

            // Add selected attachments.
            attachedFiles.forEach((file) => {
                formData.append('files', file)
            })

            // Add pasted image as a temporary attachment.
            if (pastedImage) {
                const extension = pastedImage.type.split('/')[1] || 'png'

                const imageFile = new File(
                    [pastedImage],
                    `pasted-image-${Date.now()}.${extension}`,
                    { type: pastedImage.type }
                )

                formData.append('files', imageFile)
            }

            // Poll backend for live progress updates.
            progressInterval = setInterval(async () => {
                try {
                    const progressResponse = await fetch(
                        `http://127.0.0.1:8000/ask-progress/${requestId}`
                    )

                    if (!progressResponse.ok) return

                    const progressData = await progressResponse.json()

                    if (progressData.progress === -1) {
                        setProgressMessage(
                            progressData.message || 'Something went wrong.'
                        )
                        return
                    }

                    setProgress(progressData.progress ?? 0)
                    setProgressMessage(
                        progressData.message || 'Processing...'
                    )
                } catch (error) {
                    console.error('Progress polling error:', error)
                }
            }, 500)

            const response = await fetch(
                'http://127.0.0.1:8000/ask',
                {
                    method: 'POST',
                    body: formData
                }
            )

            const data = await response.json()

            if (!response.ok) {
                throw new Error(data.detail || 'Could not generate an answer.')
            }

            if (!data.answer) {
                throw new Error('The backend did not return an answer.')
            }

            setProgress(100)
            setProgressMessage('Answer completed!')

            addAssistantMessage(chatId, data.answer)

            // Clear attachments after successful processing.
            setAttachedFiles([])

            if (pastedImagePreview) {
                URL.revokeObjectURL(pastedImagePreview)
            }

            setPastedImage(null)
            setPastedImagePreview('')
            setUploadMessage('')

        } catch (error) {
            addAssistantMessage(
                chatId,
                `Unable to get an AI answer: ${error.message}`
            )
        } finally {
            if (progressInterval) {
                clearInterval(progressInterval)
            }

            setIsScanning(false)
            setIsUploading(false)
        }
    }

    function handleImagePaste(event) {
        const items = event.clipboardData?.items
        if (!items) return

        for (const item of items) {
            if (item.type.startsWith('image/')) {
                event.preventDefault()

                const file = item.getAsFile()
                if (!file) return

                if (pastedImagePreview) {
                    URL.revokeObjectURL(pastedImagePreview)
                }

                setPastedImage(file)
                setPastedImagePreview(URL.createObjectURL(file))
                setUploadMessage(
                    'Image pasted successfully. Send your question to process it.'
                )
                return
            }
        }
    }

    async function handleUploadFiles(event) {
        const selectedFiles = Array.from(event.target.files || [])

        if (selectedFiles.length === 0) return

        const allowedExtensions = [
            '.pdf', '.docx', '.png', '.jpg', '.jpeg',
            '.webp', '.bmp', '.tif', '.tiff'
        ]

        const validFiles = selectedFiles.filter((file) => {
            const lowerName = file.name.toLowerCase()

            return allowedExtensions.some((extension) =>
                lowerName.endsWith(extension)
            )
        })

        if (validFiles.length !== selectedFiles.length) {
            setUploadMessage(
                'Only PDF, DOCX and image files are supported. Unsupported files were skipped.'
            )
        } else {
            setUploadMessage('')
        }

        if (validFiles.length === 0) {
            event.target.value = ''
            return
        }

        setAttachedFiles((previous) => [
            ...previous,
            ...validFiles
        ])

        setUploadMessage(
            `${validFiles.length} file(s) attached. They will be processed with your question.`
        )

        event.target.value = ''
    }

    function handleVoiceInput() {
        if (isListening && recognitionRef.current) {
            recognitionRef.current.stop()
            return
        }

        const SpeechRecognition =
            window.SpeechRecognition || window.webkitSpeechRecognition

        if (!SpeechRecognition) {
            setUploadMessage(
                'Voice input is not supported in this browser. Please use the latest Google Chrome or type your question.'
            )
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
                setQuestion((previous) =>
                    `${previous}${previous ? ' ' : ''}${transcript}`
                )
                setUploadMessage(
                    'Voice converted to text. Check the text, then press Send.'
                )
            }
        }

        recognition.onerror = (event) => {
            setUploadMessage(
                `Voice input error: ${event.error || 'Please try again.'}`
            )
            setIsListening(false)
        }

        recognition.onend = () => {
            setIsListening(false)
            recognitionRef.current = null
        }

        recognitionRef.current = recognition

        try {
            recognition.start()
        } catch {
            setIsListening(false)
            setUploadMessage(
                'Could not start the microphone. Please check browser microphone permission.'
            )
        }
    }

    useEffect(() => {
        return () => {
            if (recognitionRef.current) {
                recognitionRef.current.stop()
            }

            if (pastedImagePreview) {
                URL.revokeObjectURL(pastedImagePreview)
            }
        }
    }, [pastedImagePreview])

    const initials = userName
        .split(' ')
        .filter(Boolean)
        .map((part) => part[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()

    return (
        <section className="chat-page shared-chat-shell">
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
                        Ask questions and get answers from your knowledge base.
                    </p>
                </div>
            )}

            <div className="conversation-messages">
                {activeChat?.messages?.map((message) => (
                    <div
                        className={`message-row ${message.role === 'user' ? 'user-message' : 'ai-message'}`}
                        key={message.id}
                    >
                        <div className="message-avatar">
                            {message.role === 'user' ? initials : '✦'}
                        </div>

                        <div className="message-body">
                            <div className="message-author">
                                {message.role === 'user' ? userName : 'Local AI'}
                            </div>

                            {message.attachments?.length > 0 && (
                                <div className="message-attachments">
                                    {message.attachments.map((filename, index) => (
                                        <div
                                            className="message-attachment-item"
                                            key={`${filename}-${index}`}
                                        >
                                            <span>📎</span>
                                            <span>{filename}</span>
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div className="message-content">
                                {message.content}
                            </div>
                        </div>
                    </div>
                ))}
            </div>

            {isScanning && (
                <div className="scanner-section">
                    <div className="scanner-heading">
                        <span className="scanner-ai-icon">✦</span>
                        <div>
                            <strong>Local AI is thinking</strong>
                            <small>{progressMessage}</small>
                        </div>
                        <strong className="scanner-percentage">
                            {progress}%
                        </strong>
                    </div>

                    <div className="scanner-progress-track">
                        <div
                            className="scanner-progress-fill"
                            style={{
                                width: `${Math.min(100, Math.max(0, progress))}%`
                            }}
                        />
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
                        {progressMessage}
                    </p>
                </div>
            )}

            <div className="chat-input-container">
                {attachedFiles.length > 0 && (
                    <div className="attached-files-preview">
                        {attachedFiles.map((file, index) => (
                            <div className="attached-file-item" key={`${file.name}-${index}`}>
                                <span>📎 {file.name}</span>

                                <button
                                    type="button"
                                    onClick={() => {
                                        setAttachedFiles((previous) =>
                                            previous.filter((_, fileIndex) => fileIndex !== index)
                                        )
                                    }}
                                    title="Remove attachment"
                                >
                                    ✕
                                </button>
                            </div>
                        ))}
                    </div>
                )}

                <form
                    className="chat-input-box"
                    onSubmit={handleAskQuestion}
                    onPaste={handleImagePaste}
                >
                    {pastedImagePreview && (
                        <div className="pasted-image-preview">
                            <img
                                src={pastedImagePreview}
                                alt="Pasted document preview"
                                style={{
                                    maxWidth: '180px',
                                    maxHeight: '140px',
                                    objectFit: 'contain',
                                    borderRadius: '10px'
                                }}
                            />

                            <button
                                type="button"
                                onClick={() => {
                                    URL.revokeObjectURL(pastedImagePreview)
                                    setPastedImage(null)
                                    setPastedImagePreview('')
                                }}
                                title="Remove image"
                            >
                                ×
                            </button>
                        </div>
                    )}

                    <textarea
                        placeholder="Ask your question..."
                        value={question}
                        onChange={(event) => setQuestion(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter' && !event.shiftKey) {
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
                            disabled={!question.trim() || isScanning || isUploading}
                            title="Send question"
                        >
                            {isScanning ? '…' : '↑'}
                        </button>
                    </div>
                </form>

                {uploadMessage && (
                    <p
                        className={`chat-input-status ${
                            uploadMessage.toLowerCase().includes('failed') ||
                            uploadMessage.toLowerCase().includes('error')
                                ? 'error'
                                : ''
                        }`}
                        role="status"
                    >
                        {uploadMessage}
                    </p>
                )}

                <p className="chat-footer-note">
                    <span>✦</span>
                    Powered by your Local AI knowledge base.
                </p>
            </div>
        </section>
    )
}

export default SharedChat
