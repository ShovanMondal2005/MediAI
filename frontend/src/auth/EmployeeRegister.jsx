
import { useState } from 'react'
import './Auth.css'

function EmployeeRegister({ onBack, onLogin, onRegister }) {
    const [name, setName] = useState('')
    const [email, setEmail] = useState('')
    const [otp, setOtp] = useState('')
    const [challengeId, setChallengeId] = useState('')
    const [error, setError] = useState('')
    const [message, setMessage] = useState('')
    const [isLoading, setIsLoading] = useState(false)
    const [isSubmitted, setIsSubmitted] = useState(false)

    async function handleSendOTP(event) {
        event.preventDefault()
        setError('')
        setMessage('')

        if (!name.trim()) {
            setError('Please enter your full name.')
            return
        }

        if (!email.trim()) {
            setError('Please enter your email address.')
            return
        }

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
                        purpose: 'register',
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
        setError('')

        if (otp.length !== 6) {
            setError('Please enter the 6-digit OTP.')
            return
        }

        setIsLoading(true)

        try {
            await onRegister({
                challenge_id: challengeId,
                otp: otp.trim(),
                purpose: 'register',
                role: 'employee',
                name: name.trim()
            })

            setIsSubmitted(true)
        } catch (err) {
            setError(err.message || 'Registration failed. Please try again.')
        } finally {
            setIsLoading(false)
        }
    }

    function handleChangeEmail() {
        setChallengeId('')
        setOtp('')
        setMessage('')
        setError('')
    }

    if (isSubmitted) {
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
                </header>

                <main className="auth-main">
                    <div className="auth-card">
                        <div className="auth-icon employee-auth-icon">
                            ✓
                        </div>

                        <span className="auth-eyebrow">
                            REGISTRATION COMPLETE
                        </span>

                        <h1>Account Created!</h1>

                        <p className="auth-description">
                            Your employee account has been created successfully.
                            You can now sign in to your AI knowledge workspace.
                        </p>

                        <div className="auth-success">
                            Email verification successful. Your account is ready
                            to use. No Admin approval is required.
                        </div>

                        <button
                            className="auth-submit-button employee-submit"
                            onClick={onLogin}
                        >
                            Go to Employee Login <span>→</span>
                        </button>

                        <div className="auth-secure-note">
                            <span>◈</span>
                            Secure email-verified account
                        </div>
                    </div>
                </main>

                <footer className="auth-footer">
                    © 2026 Local AI Knowledge Hub
                </footer>
            </div>
        )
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
                    ← Back to login
                </button>
            </header>

            <main className="auth-main">
                <div className="auth-card">
                    <div className="auth-icon employee-auth-icon">♧</div>

                    <span className="auth-eyebrow">JOIN YOUR TEAM</span>

                    <h1>Create Account</h1>

                    <p className="auth-description">
                        Register as an employee to access your company's
                        private AI knowledge workspace.
                    </p>

                    {!challengeId ? (
                        <form onSubmit={handleSendOTP}>
                            <div className="auth-field">
                                <label htmlFor="register-name">
                                    Full Name
                                </label>

                                <input
                                    id="register-name"
                                    type="text"
                                    placeholder="Enter your full name"
                                    value={name}
                                    onChange={(event) => setName(event.target.value)}
                                    autoComplete="name"
                                    required
                                />
                            </div>

                            <div className="auth-field">
                                <label htmlFor="register-email">
                                    Email Address
                                </label>

                                <input
                                    id="register-email"
                                    type="email"
                                    placeholder="Enter your Gmail address"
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
                                {isLoading ? 'Sending OTP...' : 'Send Verification OTP'}
                                <span>→</span>
                            </button>
                        </form>
                    ) : (
                        <form onSubmit={handleVerifyOTP}>
                            <div className="auth-field">
                                <label>Full Name</label>
                                <input value={name} disabled />
                            </div>

                            <div className="auth-field">
                                <label>Email Address</label>
                                <input value={email} disabled />
                            </div>

                            <div className="auth-field">
                                <label htmlFor="register-otp">
                                    6-Digit Email OTP
                                </label>

                                <input
                                    id="register-otp"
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
                                {isLoading ? 'Verifying...' : 'Verify OTP & Create Account'}
                                <span>→</span>
                            </button>

                            <button
                                type="button"
                                className="auth-back-button"
                                onClick={handleChangeEmail}
                                disabled={isLoading}
                                style={{ marginTop: '14px', width: '100%' }}
                            >
                                Change Details
                            </button>
                        </form>
                    )}

                    <div className="auth-register-row">
                        Already have an account?

                        <button type="button" onClick={onLogin}>
                            Sign in
                        </button>
                    </div>

                    <div className="auth-secure-note">
                        <span>◈</span>
                        Secure email verification
                    </div>
                </div>
            </main>

            <footer className="auth-footer">
                © 2026 Local AI Knowledge Hub
            </footer>
        </div>
    )
}

export default EmployeeRegister
