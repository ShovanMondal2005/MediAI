
import { useState } from 'react'
import './Auth.css'

function EmployeeLogin({ onBack, onLogin, onCreateAccount }) {
    const [email, setEmail] = useState('')
    const [otp, setOtp] = useState('')
    const [challengeId, setChallengeId] = useState('')
    const [error, setError] = useState('')
    const [message, setMessage] = useState('')
    const [isLoading, setIsLoading] = useState(false)

    async function handleSendOTP(event) {
        event.preventDefault()

        if (!email.trim()) {
            setError('Please enter your email address.')
            return
        }

        setError('')
        setMessage('')
        setIsLoading(true)

        try {
            const response = await fetch(
                'http://127.0.0.1:8000/auth/otp/send',
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        email: email.trim().toLowerCase(),
                        purpose: 'login',
                        role: 'employee'
                    })
                }
            )

            const data = await response.json()

            if (!response.ok) {
                throw new Error(data.detail || 'Could not send OTP.')
            }

            setChallengeId(data.challenge_id)
            setMessage('OTP sent successfully to your email.')
        } catch (err) {
            setError(err.message || 'Failed to send OTP.')
        } finally {
            setIsLoading(false)
        }
    }

    async function handleVerifyOTP(event) {
        event.preventDefault()

        if (!otp.trim() || otp.length !== 6) {
            setError('Please enter the 6-digit OTP.')
            return
        }

        setError('')
        setIsLoading(true)

        try {
            await onLogin({
                challenge_id: challengeId,
                otp: otp.trim(),
                purpose: 'login',
                role: 'employee'
            })
        } catch (err) {
            setError(err.message || 'OTP verification failed.')
        } finally {
            setIsLoading(false)
        }
    }

    function handleChangeEmail() {
        setChallengeId('')
        setOtp('')
        setError('')
        setMessage('')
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
                    <div className="auth-icon employee-auth-icon">♧</div>

                    <span className="auth-eyebrow">TEAM ACCESS</span>

                    <h1>Employee Login</h1>

                    <p className="auth-description">
                        Sign in to explore company documents and ask questions
                        to your AI knowledge assistant.
                    </p>

                    {!challengeId ? (
                        <form onSubmit={handleSendOTP}>
                            <div className="auth-field">
                                <label htmlFor="employee-email">
                                    Email Address
                                </label>

                                <input
                                    id="employee-email"
                                    type="email"
                                    placeholder="Enter your email"
                                    value={email}
                                    onChange={(event) => setEmail(event.target.value)}
                                    autoComplete="email"
                                    required
                                />
                            </div>

                            {error && (
                                <div className="auth-error">
                                    {error}
                                </div>
                            )}

                            <button
                                type="submit"
                                className="auth-submit-button employee-submit"
                                disabled={isLoading}
                            >
                                {isLoading ? 'Sending OTP...' : 'Send Login OTP'}
                                <span>→</span>
                            </button>
                        </form>
                    ) : (
                        <form onSubmit={handleVerifyOTP}>
                            <div className="auth-field">
                                <label>Email Address</label>
                                <input
                                    type="email"
                                    value={email}
                                    disabled
                                />
                            </div>

                            <div className="auth-field">
                                <label htmlFor="employee-otp">
                                    6-Digit Email OTP
                                </label>

                                <input
                                    id="employee-otp"
                                    type="text"
                                    placeholder="Enter your OTP"
                                    value={otp}
                                    onChange={(event) =>
                                        setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))
                                    }
                                    inputMode="numeric"
                                    maxLength={6}
                                    autoComplete="one-time-code"
                                    required
                                />
                            </div>

                            {message && (
                                <div className="auth-success">
                                    {message}
                                </div>
                            )}

                            {error && (
                                <div className="auth-error">
                                    {error}
                                </div>
                            )}

                            <button
                                type="submit"
                                className="auth-submit-button employee-submit"
                                disabled={isLoading}
                            >
                                {isLoading ? 'Verifying...' : 'Verify & Sign in'}
                                <span>→</span>
                            </button>

                            <button
                                type="button"
                                className="auth-back-button"
                                onClick={handleChangeEmail}
                                disabled={isLoading}
                                style={{ marginTop: '14px', width: '100%' }}
                            >
                                Change Email Address
                            </button>
                        </form>
                    )}

                    <div className="auth-register-row">
                        Don't have an account?

                        <button type="button" onClick={onCreateAccount}>
                            Create an account
                        </button>
                    </div>

                    <div className="auth-secure-note">
                        <span>◈</span>
                        Secure employee access
                    </div>
                </div>
            </main>

            <footer className="auth-footer">
                © 2026 Local AI Knowledge Hub
            </footer>
        </div>
    )
}

export default EmployeeLogin
