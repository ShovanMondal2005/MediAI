
import getpass
import re

from pwdlib import PasswordHash

from auth_database import get_connection


password_hash = PasswordHash.recommended()


def create_admin():

    connection = get_connection()
    cursor = connection.cursor()

    # Check whether an Admin already exists
    cursor.execute("""
        SELECT id FROM users
        WHERE role = 'admin'
        LIMIT 1
    """)

    existing_admin = cursor.fetchone()

    if existing_admin:
        print("\nAn Admin account already exists.")
        connection.close()
        return

    print("\n========== LOCAL AI ADMIN SETUP ==========\n")

    name = input("Enter Admin Name: ").strip()
    email = input("Enter Admin Email: ").strip().lower()

    if len(name) < 2:
        print("Invalid name.")
        connection.close()
        return

    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        print("Invalid email address.")
        connection.close()
        return

    password = getpass.getpass("Create Admin Password: ")
    confirm_password = getpass.getpass("Confirm Admin Password: ")

    if len(password) < 8:
        print("Password must contain at least 8 characters.")
        connection.close()
        return

    if password != confirm_password:
        print("Passwords do not match.")
        connection.close()
        return

    hashed_password = password_hash.hash(password)

    try:
        cursor.execute("""
            INSERT INTO users (
                name,
                email,
                password_hash,
                role,
                status
            )
            VALUES (?, ?, ?, 'admin', 'approved')
        """, (name, email, hashed_password))

        connection.commit()

        print("\nAdmin account created successfully!")
        print("You can now login through the Admin Portal.")

    except Exception as error:
        print("\nError creating Admin:", error)

    finally:
        connection.close()


if __name__ == "__main__":
    create_admin()
