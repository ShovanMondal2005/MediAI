
import { useState } from 'react'
import './Welcome.css'

function Welcome({ onSelectRole }) {
    const [selectedRole, setSelectedRole] = useState('')

    function handleContinue() {
        if (!selectedRole) return

        onSelectRole(selectedRole)
    }

    return (
        <div className="welcome-page">

            <div className="welcome-background">
                <div className="welcome-glow glow-one"></div>
                <div className="welcome-glow glow-two"></div>
            </div>

            <header className="welcome-header">
                <div className="welcome-brand">
                    <div className="welcome-brand-icon">✦</div>

                    <div>
                        <h2>Local AI</h2>
                        <span>KNOWLEDGE HUB</span>
                    </div>
                </div>

                <div className="welcome-header-status">
                    <span></span>
                    Local AI Workspace
                </div>
            </header>

            <main className="welcome-main">

                <div className="welcome-intro">
                    <span className="welcome-eyebrow">
                        YOUR INTELLIGENT WORKSPACE
                    </span>

                    <h1>
                        Welcome to your
                        <span> Knowledge Hub.</span>
                    </h1>

                    <p>
                        Access your company's knowledge, explore documents
                        and get intelligent answers with your local AI assistant.
                    </p>
                </div>

                <div className="welcome-role-heading">
                    <h2>Choose your workspace</h2>
                    <p>Select how you want to continue.</p>
                </div>

                <div className="welcome-role-cards">

                    <button
                        className={`welcome-role-card admin-card ${
                            selectedRole === 'admin' ? 'selected' : ''
                        }`}
                        onClick={() => setSelectedRole('admin')}
                    >
                        <div className="role-card-top">
                            <div className="role-icon admin-icon">
                                <span>♙</span>
                            </div>

                            <span className="role-card-arrow">↗</span>
                        </div>

                        <div className="role-card-content">
                            <span className="role-label">MANAGEMENT ACCESS</span>
                            <h3>Admin Portal</h3>

                            <p>
                                Manage company documents, employee accounts,
                                AI activity and workspace settings.
                            </p>
                        </div>

                        <div className="role-card-footer">
                            <span>Continue as Admin</span>
                            <span>→</span>
                        </div>
                    </button>

                    <button
                        className={`welcome-role-card employee-card ${
                            selectedRole === 'employee' ? 'selected' : ''
                        }`}
                        onClick={() => setSelectedRole('employee')}
                    >
                        <div className="role-card-top">
                            <div className="role-icon employee-icon">
                                <span>♧</span>
                            </div>

                            <span className="role-card-arrow">↗</span>
                        </div>

                        <div className="role-card-content">
                            <span className="role-label">TEAM ACCESS</span>
                            <h3>Employee Portal</h3>

                            <p>
                                Explore company knowledge, ask questions
                                and get answers from your documents.
                            </p>
                        </div>

                        <div className="role-card-footer">
                            <span>Continue as Employee</span>
                            <span>→</span>
                        </div>
                    </button>

                </div>

                <button
                    className="welcome-continue-button"
                    onClick={handleContinue}
                    disabled={!selectedRole}
                >
                    Continue to Login <span>→</span>
                </button>

                <div className="welcome-security">
                    <span>◈</span>
                    Your workspace is powered by private local AI.
                </div>

            </main>

            <footer className="welcome-footer">
                <span>© 2026 Local AI Knowledge Hub</span>
                <span>PRIVATE · SECURE · LOCAL</span>
            </footer>

        </div>
    )
}

export default Welcome
