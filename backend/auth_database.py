
import sqlite3
from pathlib import Path


# Database file location
BASE_DIR = Path(__file__).resolve().parent
DATABASE_PATH = BASE_DIR / "auth_users.db"


def get_connection():
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def create_auth_tables():
    connection = get_connection()
    cursor = connection.cursor()

    # Users table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL DEFAULT '',
            role TEXT NOT NULL DEFAULT 'employee',
            status TEXT NOT NULL DEFAULT 'approved',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            approved_at TIMESTAMP,
            is_main_admin INTEGER NOT NULL DEFAULT 0,
            created_by_user_id INTEGER
        )
    """)

    # Migrate existing databases
    cursor.execute("PRAGMA table_info(users)")
    columns = [row["name"] for row in cursor.fetchall()]

    if "is_main_admin" not in columns:
        cursor.execute("""
            ALTER TABLE users
            ADD COLUMN is_main_admin INTEGER NOT NULL DEFAULT 0
        """)

    if "created_by_user_id" not in columns:
        cursor.execute("""
            ALTER TABLE users
            ADD COLUMN created_by_user_id INTEGER
        """)

    # OTP verification table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS otp_challenges (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT NOT NULL,
            otp_hash TEXT NOT NULL,
            purpose TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            verified_at TEXT,
            used INTEGER NOT NULL DEFAULT 0
        )
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_otp_email_purpose
        ON otp_challenges(email, purpose)
    """)

    # Main Admin handover requests
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS admin_handover_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            from_admin_id INTEGER NOT NULL,
            to_admin_id INTEGER NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            responded_at TIMESTAMP,
            FOREIGN KEY (from_admin_id) REFERENCES users(id),
            FOREIGN KEY (to_admin_id) REFERENCES users(id)
        )
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_handover_recipient
        ON admin_handover_requests(to_admin_id, status)
    """)

    # Existing pending employees become approved
    cursor.execute("""
        UPDATE users
        SET status = 'approved',
            approved_at = COALESCE(
                approved_at,
                CURRENT_TIMESTAMP
            )
        WHERE role = 'employee'
        AND status = 'pending'
    """)

    connection.commit()
    connection.close()


# --------------------------------------------------
# EMPLOYEE ACCOUNT
# --------------------------------------------------

def create_employee(name, email, password_hash=""):
    connection = get_connection()

    try:
        cursor = connection.cursor()

        cursor.execute("""
            INSERT INTO users (
                name, email, password_hash,
                role, status, approved_at
            )
            VALUES (?, ?, '', 'employee',
                    'approved', CURRENT_TIMESTAMP)
        """, (name, email))

        connection.commit()
        return cursor.lastrowid

    except sqlite3.IntegrityError:
        return None

    finally:
        connection.close()


# --------------------------------------------------
# USER LOOKUP
# --------------------------------------------------

def get_user_by_email(email):
    connection = get_connection()
    cursor = connection.cursor()

    cursor.execute(
        "SELECT * FROM users WHERE email = ?",
        (email,)
    )

    user = cursor.fetchone()
    connection.close()
    return user


def get_user_by_id(user_id):
    connection = get_connection()
    cursor = connection.cursor()

    cursor.execute(
        "SELECT * FROM users WHERE id = ?",
        (user_id,)
    )

    user = cursor.fetchone()
    connection.close()
    return user


# --------------------------------------------------
# MAIN ADMIN MANAGEMENT
# --------------------------------------------------

def create_first_main_admin_account(name, email):
    """
    Creates the first Main Admin only.
    Fails if a Main Admin already exists.
    """

    connection = get_connection()

    try:
        cursor = connection.cursor()
        cursor.execute("BEGIN IMMEDIATE")

        cursor.execute("""
            SELECT id
            FROM users
            WHERE role = 'admin'
            AND is_main_admin = 1
            LIMIT 1
        """)

        if cursor.fetchone():
            connection.rollback()
            return None

        cursor.execute("""
            INSERT INTO users (
                name, email, password_hash,
                role, status, approved_at,
                is_main_admin
            )
            VALUES (?, ?, '', 'admin',
                    'approved', CURRENT_TIMESTAMP, 1)
        """, (name, email))

        user_id = cursor.lastrowid
        connection.commit()
        return user_id

    except sqlite3.IntegrityError:
        connection.rollback()
        return None

    finally:
        connection.close()


def create_admin_account(
    name,
    email,
    created_by_user_id=None,
    is_main_admin=False
):
    """
    Creates an Admin account.
    The API must verify that the creator is a Main Admin.
    """

    connection = get_connection()

    try:
        cursor = connection.cursor()

        cursor.execute("""
            INSERT INTO users (
                name, email, password_hash,
                role, status, approved_at,
                is_main_admin, created_by_user_id
            )
            VALUES (?, ?, '', 'admin',
                    'approved', CURRENT_TIMESTAMP, ?, ?)
        """, (
            name,
            email,
            1 if is_main_admin else 0,
            created_by_user_id
        ))

        connection.commit()
        return cursor.lastrowid

    except sqlite3.IntegrityError:
        return None

    finally:
        connection.close()


def get_all_admins():
    connection = get_connection()
    cursor = connection.cursor()

    cursor.execute("""
        SELECT
            id,
            name,
            email,
            status,
            is_main_admin,
            created_at,
            created_by_user_id
        FROM users
        WHERE role = 'admin'
        ORDER BY is_main_admin DESC, created_at DESC
    """)

    admins = cursor.fetchall()
    connection.close()
    return admins


def deactivate_admin(user_id):
    """
    A Main Admin cannot be deactivated through this function.
    """

    connection = get_connection()

    try:
        cursor = connection.cursor()

        cursor.execute("""
            UPDATE users
            SET status = 'inactive'
            WHERE id = ?
            AND role = 'admin'
            AND is_main_admin = 0
        """, (user_id,))

        connection.commit()
        return cursor.rowcount > 0

    finally:
        connection.close()


# --------------------------------------------------
# MAIN ADMIN HANDOVER
# --------------------------------------------------

def create_handover_request(from_admin_id, to_admin_id):
    connection = get_connection()

    try:
        cursor = connection.cursor()
        cursor.execute("BEGIN IMMEDIATE")

        cursor.execute("""
            SELECT id
            FROM users
            WHERE id = ?
            AND role = 'admin'
            AND status = 'approved'
            AND is_main_admin = 1
        """, (from_admin_id,))

        if not cursor.fetchone():
            connection.rollback()
            return None

        cursor.execute("""
            SELECT id
            FROM users
            WHERE id = ?
            AND role = 'admin'
            AND status = 'approved'
            AND is_main_admin = 0
        """, (to_admin_id,))

        if not cursor.fetchone():
            connection.rollback()
            return None

        cursor.execute("""
            SELECT id
            FROM admin_handover_requests
            WHERE from_admin_id = ?
            AND status = 'pending'
        """, (from_admin_id,))

        if cursor.fetchone():
            connection.rollback()
            return None

        cursor.execute("""
            INSERT INTO admin_handover_requests (
                from_admin_id,
                to_admin_id,
                status
            )
            VALUES (?, ?, 'pending')
        """, (from_admin_id, to_admin_id))

        request_id = cursor.lastrowid
        connection.commit()
        return request_id

    except sqlite3.Error:
        connection.rollback()
        return None

    finally:
        connection.close()


def get_handover_requests(user_id):
    connection = get_connection()
    cursor = connection.cursor()

    cursor.execute("""
        SELECT
            r.id,
            r.from_admin_id,
            r.to_admin_id,
            r.status,
            r.created_at,
            sender.name AS sender_name,
            sender.email AS sender_email
        FROM admin_handover_requests r
        JOIN users sender
            ON sender.id = r.from_admin_id
        WHERE r.to_admin_id = ?
        AND r.status = 'pending'
        ORDER BY r.created_at DESC
    """, (user_id,))

    requests = cursor.fetchall()
    connection.close()
    return requests


def respond_to_handover(request_id, recipient_id, accept):
    """
    Only the selected Admin can accept or reject.
    On acceptance, the previous Main Admin becomes a normal Admin.
    """

    connection = get_connection()

    try:
        cursor = connection.cursor()
        cursor.execute("BEGIN IMMEDIATE")

        cursor.execute("""
            SELECT *
            FROM admin_handover_requests
            WHERE id = ?
            AND to_admin_id = ?
            AND status = 'pending'
        """, (request_id, recipient_id))

        request = cursor.fetchone()

        if not request:
            connection.rollback()
            return False

        sender_id = request["from_admin_id"]

        if not accept:
            cursor.execute("""
                UPDATE admin_handover_requests
                SET status = 'rejected',
                    responded_at = CURRENT_TIMESTAMP
                WHERE id = ?
            """, (request_id,))

            connection.commit()
            return True

        # Verify both accounts are still active Admins
        cursor.execute("""
            SELECT id
            FROM users
            WHERE id = ?
            AND role = 'admin'
            AND status = 'approved'
            AND is_main_admin = 1
        """, (sender_id,))

        if not cursor.fetchone():
            connection.rollback()
            return False

        cursor.execute("""
            SELECT id
            FROM users
            WHERE id = ?
            AND role = 'admin'
            AND status = 'approved'
            AND is_main_admin = 0
        """, (recipient_id,))

        if not cursor.fetchone():
            connection.rollback()
            return False

        # Old Main Admin becomes a normal Admin
        cursor.execute("""
            UPDATE users
            SET is_main_admin = 0
            WHERE id = ?
            AND role = 'admin'
        """, (sender_id,))

        # Selected Admin becomes Main Admin
        cursor.execute("""
            UPDATE users
            SET is_main_admin = 1
            WHERE id = ?
            AND role = 'admin'
        """, (recipient_id,))

        cursor.execute("""
            UPDATE admin_handover_requests
            SET status = 'accepted',
                responded_at = CURRENT_TIMESTAMP
            WHERE id = ?
        """, (request_id,))

        connection.commit()
        return True

    except sqlite3.Error:
        connection.rollback()
        return False

    finally:
        connection.close()


# --------------------------------------------------
# OTP MANAGEMENT
# --------------------------------------------------

def create_otp_challenge(
    email,
    otp_hash,
    purpose,
    expires_at,
    created_at
):
    connection = get_connection()

    try:
        cursor = connection.cursor()

        cursor.execute("""
            UPDATE otp_challenges
            SET used = 1
            WHERE email = ?
            AND purpose = ?
            AND used = 0
        """, (email, purpose))

        cursor.execute("""
            INSERT INTO otp_challenges (
                email, otp_hash, purpose,
                expires_at, created_at
            )
            VALUES (?, ?, ?, ?, ?)
        """, (
            email,
            otp_hash,
            purpose,
            expires_at,
            created_at
        ))

        connection.commit()
        return cursor.lastrowid

    finally:
        connection.close()


def get_otp_challenge(challenge_id):
    connection = get_connection()
    cursor = connection.cursor()

    cursor.execute("""
        SELECT *
        FROM otp_challenges
        WHERE id = ?
    """, (challenge_id,))

    challenge = cursor.fetchone()
    connection.close()
    return challenge


def increment_otp_attempts(challenge_id):
    connection = get_connection()

    connection.execute("""
        UPDATE otp_challenges
        SET attempts = attempts + 1
        WHERE id = ?
    """, (challenge_id,))

    connection.commit()
    connection.close()


def mark_otp_verified(challenge_id, verified_at):
    connection = get_connection()

    connection.execute("""
        UPDATE otp_challenges
        SET verified_at = ?
        WHERE id = ?
        AND used = 0
    """, (verified_at, challenge_id))

    connection.commit()
    connection.close()


def mark_otp_used(challenge_id):
    connection = get_connection()

    connection.execute("""
        UPDATE otp_challenges
        SET used = 1
        WHERE id = ?
    """, (challenge_id,))

    connection.commit()
    connection.close()


def delete_expired_otps(current_time):
    connection = get_connection()

    connection.execute("""
        DELETE FROM otp_challenges
        WHERE expires_at < ?
    """, (current_time,))

    connection.commit()
    connection.close()


# --------------------------------------------------
# LEGACY EMPLOYEE APPROVAL FUNCTIONS
# --------------------------------------------------

def get_pending_employees():
    connection = get_connection()
    cursor = connection.cursor()

    cursor.execute("""
        SELECT id, name, email, created_at
        FROM users
        WHERE role = 'employee'
        AND status = 'pending'
        ORDER BY created_at DESC
    """)

    employees = cursor.fetchall()
    connection.close()
    return employees


def update_employee_status(user_id, new_status):
    if new_status not in ("approved", "rejected"):
        return False

    connection = get_connection()

    cursor = connection.cursor()

    cursor.execute("""
        UPDATE users
        SET status = ?
        WHERE id = ?
        AND role = 'employee'
    """, (new_status, user_id))

    connection.commit()
    updated = cursor.rowcount > 0
    connection.close()

    return updated


# Initialize database tables
create_auth_tables()
