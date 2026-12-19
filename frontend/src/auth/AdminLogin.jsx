
import { useState } from 'react'
import './Auth.css'

const API_URL = 'http://127.0.0.1:8000'

function AdminLogin({ onBack, onLogin }) {
    const [email, setEmail] = useState('')
    const [otp, setOtp] = useState('')
    const [challengeId, setChallengeId] = useState(null)
    const [error, setError] = useState('')
    const [message, setMessage] = useState('')
    const [isLoading, setIsLoading] = useState(false)

    async function handleSendOTP(event) {
        event.preventDefault()

        if (!email.trim()) {
            setError('Please enter your admin email.')
            return
        }

        setError('')
        setMessage('')
        setIsLoading(true)

        try {
            const response = await fetch(`${API_URL}/auth/otp/send`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    email: email.trim().toLowerCase(),
                    purpose: 'login',
                    role: 'admin'
                })
            })

            const data = await response.json()

            if (!response.ok) {
                throw new Error(data.detail || 'Unable to send OTP.')
            }

            setChallengeId(data.challenge_id)
            setMessage('OTP sent successfully. Please check your Gmail.')
        } catch (err) {
            setError(err.message || 'Unable to send OTP.')
        } finally {
            setIsLoading(false)
        }
    }

    async function handleVerifyOTP(event) {
        event.preventDefault()

        if (!challengeId || otp.length !== 6) {
            setError('Please enter the 6-digit OTP.')
            return
        }

        setError('')
        setIsLoading(true)

        try {
            await onLogin({
                challenge_id: challengeId,
                otp,
                purpose: 'login',
                role: 'admin'
            })
        } catch (err) {
            setError(err.message || 'OTP verification failed.')
        } finally {
            setIsLoading(false)
        }
    }

    return (
        <div className="auth-page">

            <div className="auth-background">
                <div className="auth-glow auth-glow-one"></div>
                <div className="auth-glow auth-glow-two"></div>
            </div>

            <header className="auth-header">
                <button className="auth-brand" onClick={onBack}>
                    <span className="auth-brand-icon">✦</span>
                    <span>
                        <strong>Local AI</strong>
                        <small>KNOWLEDGE HUB</small>
                    </span>
                </button>

                <button className="auth-back-button" onClick={onBack}>
                    ← Back to home
                </button>
            </header>

            <main className="auth-main">

                <div className="auth-card">

                    <div className="auth-icon admin-auth-icon">
                        ♙
                    </div>

                    <span className="auth-eyebrow">MANAGEMENT ACCESS</span>

                    <h1>Admin Login</h1>

                    <p className="auth-description">
                        Sign in securely using your Gmail verification code.
                    </p>

                    <form onSubmit={challengeId ? handleVerifyOTP : handleSendOTP}>

                        <div className="auth-field">
                            <label htmlFor="admin-email">Email Address</label>

                            <input
                                id="admin-email"
                                type="email"
                                placeholder="Enter your admin email"
                                value={email}
                                onChange={(event) => {
                                    setEmail(event.target.value)
                                    setChallengeId(null)
                                    setOtp('')
                                    setMessage('')
                                    setError('')
                                }}
                                autoComplete="email"
                                disabled={!!challengeId}
                                required
                            />
                        </div>

                        {challengeId && (
                            <div className="auth-field">
                                <label htmlFor="admin-otp">Email Verification OTP</label>

                                <input
                                    id="admin-otp"
                                    type="text"
                                    inputMode="numeric"
                                    maxLength={6}
                                    placeholder="Enter 6-digit OTP"
                                    value={otp}
                                    onChange={(event) => {
                                        setOtp(event.target.value.replace(/\D/g, ''))
                                    }}
                                    autoComplete="one-time-code"
                                    required
                                />
                            </div>
                        )}

                        {error && (
                            <div className="auth-error">
                                {error}
                            </div>
                        )}

                        {message && (
                            <div className="auth-success">
                                {message}
                            </div>
                        )}

                        <button
                            type="submit"
                            className="auth-submit-button admin-submit"
                            disabled={isLoading}
                        >
                            {isLoading
                                ? 'Please wait...'
                                : challengeId
                                    ? 'Verify OTP & Login'
                                    : 'Send Login OTP'
                            }
                            <span>→</span>
                        </button>

                        {challengeId && (
                            <button
                                type="button"
                                className="auth-text-button"
                                onClick={() => {
                                    setChallengeId(null)
                                    setOtp('')
                                    setMessage('')
                                    setError('')
                                }}
                                style={{ marginTop: '15px' }}
                            >
                                Change email address
                            </button>
                        )}

                    </form>

                    <div className="auth-secure-note">
                        <span>◈</span>
                        Secure administrator access with Email OTP
                    </div>

                </div>

            </main>

            <footer className="auth-footer">
                © 2026 Local AI Knowledge Hub
            </footer>

        </div>
    )
}

export default AdminLogin
