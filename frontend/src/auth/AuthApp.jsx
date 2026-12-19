
import { useEffect, useState } from 'react'

import Welcome from './Welcome'
import AdminLogin from './AdminLogin'
import EmployeeLogin from './EmployeeLogin'
import EmployeeRegister from './EmployeeRegister'

import AdminDashboard from '../AdminDashboard'
import App from '../App'

const API_URL = 'http://127.0.0.1:8000'

function AuthApp() {
    const [screen, setScreen] = useState('welcome')
    const [role, setRole] = useState('')
    const [isChecking, setIsChecking] = useState(true)

    const [mainAdminName, setMainAdminName] = useState('')
    const [mainAdminEmail, setMainAdminEmail] = useState('')
    const [isCreating, setIsCreating] = useState(false)
    const [setupError, setSetupError] = useState('')
    const [setupSuccess, setSetupSuccess] = useState(false)

    async function checkMainAdminSetup() {
        try {
            const response = await fetch(
                `${API_URL}/auth/main-admin/status`
            )

            const data = await response.json()

            if (!response.ok) {
                throw new Error('Could not check Main Admin status.')
            }

            setScreen(
                data.main_admin_exists
                    ? 'welcome'
                    : 'firstMainAdmin'
            )
        } catch (error) {
            setSetupError(error.message)
            setScreen('welcome')
        }
    }

    // Check existing login session and Main Admin setup
    useEffect(() => {
        async function checkSession() {
            const token = localStorage.getItem('access_token')

            if (!token) {
                await checkMainAdminSetup()
                setIsChecking(false)
                return
            }

            try {
                const response = await fetch(`${API_URL}/auth/me`, {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                })

                if (!response.ok) {
                    throw new Error('Session expired')
                }

                const data = await response.json()
                const user = data.user

                localStorage.setItem('user_role', user.role)
                localStorage.setItem('userName', user.name || user.email)
                localStorage.setItem('user_email', user.email)

                setRole(user.role)
                setScreen('dashboard')
            } catch (error) {
                localStorage.removeItem('access_token')
                localStorage.removeItem('user_role')
                localStorage.removeItem('userName')
                localStorage.removeItem('user_email')

                await checkMainAdminSetup()
            } finally {
                setIsChecking(false)
            }
        }

        checkSession()
    }, [])

    // Create the first Main Admin
    async function handleCreateFirstMainAdmin(event) {
        event.preventDefault()

        setSetupError('')
        setIsCreating(true)

        try {
            const response = await fetch(
                `${API_URL}/auth/main-admin/first`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        name: mainAdminName.trim(),
                        email: mainAdminEmail.trim()
                    })
                }
            )

            const data = await response.json()

            if (!response.ok) {
                throw new Error(
                    data.detail || 'Main Admin creation failed.'
                )
            }

            setSetupSuccess(true)
            setScreen('firstMainAdminSuccess')
        } catch (error) {
            setSetupError(error.message)
        } finally {
            setIsCreating(false)
        }
    }

    // Verify OTP and login
    async function handleLogin(loginData) {
        const response = await fetch(`${API_URL}/auth/otp/verify`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(loginData)
        })

        const data = await response.json()

        if (!response.ok) {
            throw new Error(data.detail || 'OTP verification failed.')
        }

        localStorage.setItem('access_token', data.access_token)
        localStorage.setItem('user_role', data.user.role)
        localStorage.setItem(
            'userName',
            data.user.name || data.user.email
        )
        localStorage.setItem('user_email', data.user.email)

        setRole(data.user.role)
        setScreen('dashboard')
    }

    // Verify OTP and create employee account
    async function handleRegister(registerData) {
        const response = await fetch(`${API_URL}/auth/otp/verify`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(registerData)
        })

        const data = await response.json()

        if (!response.ok) {
            throw new Error(data.detail || 'Registration failed.')
        }

        return data
    }

    // Logout
    function handleLogout() {
        localStorage.removeItem('access_token')
        localStorage.removeItem('user_role')
        localStorage.removeItem('userName')
        localStorage.removeItem('user_email')

        setRole('')
        setScreen('welcome')
    }

    if (isChecking) {
        return (
            <div style={{
                minHeight: '100vh',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: '#090b16',
                color: 'white',
                fontFamily: 'Arial'
            }}>
                Checking login session...
            </div>
        )
    }

    // First Main Admin setup page
    if (screen === 'firstMainAdmin') {
        return (
            <div style={{
                minHeight: '100vh',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '20px',
                background: '#090b16',
                color: 'white',
                fontFamily: 'Arial'
            }}>
                <form
                    onSubmit={handleCreateFirstMainAdmin}
                    style={{
                        width: '100%',
                        maxWidth: '420px',
                        padding: '32px',
                        borderRadius: '16px',
                        background: '#151a2b',
                        border: '1px solid #303950'
                    }}
                >
                    <h2 style={{ marginTop: 0 }}>
                        Create Main Admin
                    </h2>

                    <p style={{ color: '#aab3c5', lineHeight: 1.6 }}>
                        Create the first Main Admin account to manage
                        your Medical AI Assistant.
                    </p>

                    <label>Full Name</label>
                    <input
                        type="text"
                        value={mainAdminName}
                        onChange={(e) => setMainAdminName(e.target.value)}
                        placeholder="Enter your full name"
                        required
                        minLength={2}
                        style={inputStyle}
                    />

                    <label>Email Address</label>
                    <input
                        type="email"
                        value={mainAdminEmail}
                        onChange={(e) => setMainAdminEmail(e.target.value)}
                        placeholder="Enter your Gmail address"
                        required
                        style={inputStyle}
                    />

                    {setupError && (
                        <p style={{ color: '#ff7777' }}>
                            {setupError}
                        </p>
                    )}

                    <button
                        type="submit"
                        disabled={isCreating}
                        style={buttonStyle}
                    >
                        {isCreating
                            ? 'Creating Account...'
                            : 'Create Main Admin'}
                    </button>
                </form>
            </div>
        )
    }

    if (screen === 'firstMainAdminSuccess' && setupSuccess) {
        return (
            <div style={{
                minHeight: '100vh',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '20px',
                background: '#090b16',
                color: 'white',
                fontFamily: 'Arial'
            }}>
                <div style={{
                    maxWidth: '420px',
                    width: '100%',
                    padding: '32px',
                    borderRadius: '16px',
                    background: '#151a2b',
                    textAlign: 'center'
                }}>
                    <h2>Main Admin Created Successfully!</h2>
                    <p style={{ color: '#aab3c5' }}>
                        Now login using your registered Gmail address.
                        You will receive an OTP.
                    </p>
                    <button
                        onClick={() => {
                            setRole('admin')
                            setScreen('adminLogin')
                        }}
                        style={buttonStyle}
                    >
                        Continue to Admin Login
                    </button>
                </div>
            </div>
        )
    }

    if (screen === 'welcome') {
        return (
            <Welcome
                onSelectRole={(selectedRole) => {
                    setRole(selectedRole)
                    setScreen(
                        selectedRole === 'admin'
                            ? 'adminLogin'
                            : 'employeeLogin'
                    )
                }}
            />
        )
    }

    if (screen === 'adminLogin') {
        return (
            <AdminLogin
                onBack={() => setScreen('welcome')}
                onLogin={handleLogin}
            />
        )
    }

    if (screen === 'employeeLogin') {
        return (
            <EmployeeLogin
                onBack={() => setScreen('welcome')}
                onLogin={handleLogin}
                onCreateAccount={() => setScreen('register')}
            />
        )
    }

    if (screen === 'register') {
        return (
            <EmployeeRegister
                onBack={() => setScreen('employeeLogin')}
                onLogin={() => setScreen('employeeLogin')}
                onRegister={handleRegister}
            />
        )
    }

    if (screen === 'dashboard') {
        if (role === 'admin') {
            return <AdminDashboard onLogout={handleLogout} />
        }

        if (role === 'employee') {
            return <App onLogout={handleLogout} />
        }
    }

    return <Welcome onSelectRole={(selectedRole) => {
        setRole(selectedRole)
        setScreen(
            selectedRole === 'admin'
                ? 'adminLogin'
                : 'employeeLogin'
        )
    }} />
}

const inputStyle = {
    display: 'block',
    width: '100%',
    boxSizing: 'border-box',
    padding: '13px',
    margin: '9px 0 20px',
    borderRadius: '8px',
    border: '1px solid #3b4560',
    background: '#0d1220',
    color: 'white',
    outline: 'none'
}

const buttonStyle = {
    width: '100%',
    padding: '14px',
    border: 'none',
    borderRadius: '8px',
    background: '#536dfe',
    color: 'white',
    fontWeight: 'bold',
    cursor: 'pointer',
    marginTop: '12px'
}

export default AuthApp
