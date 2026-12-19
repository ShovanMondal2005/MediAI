
from auth import router as auth_router
from fastapi import FastAPI, UploadFile, File, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pathlib import Path
from uuid import uuid4
from pydantic import BaseModel
from datetime import datetime, timezone
import sqlite3
import mimetypes
import uuid
from starlette.concurrency import run_in_threadpool
from vector import (
    chunk_pdf_text,
    extract_multiple_pdf_text,
    summarize_multiple_documents,
    index_document,
    delete_document_from_vector_store,
    answer_question,
    extract_attachment_text,
    SUPPORTED_EXTENSIONS
)


# =====================================================
# APP CONFIGURATION
# =====================================================

app = FastAPI(title="Local AI RAG Agent")
# Store progress of ongoing AI questions
ASK_PROGRESS = {}
@app.get("/ask-progress/{request_id}")
async def get_ask_progress(request_id: str):

    return ASK_PROGRESS.get(
        request_id,
        {
            "progress": 0,
            "message": "Waiting..."
        }
    )
app.include_router(auth_router)

BASE_DIR = Path(__file__).resolve().parent.parent
UPLOAD_DIR = BASE_DIR / "uploaded_pdfs"
DB_PATH = BASE_DIR / "local_ai.db"

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

MAX_FILE_SIZE = 25 * 1024 * 1024  # 25 MB per file


# =====================================================
# DATABASE CONNECTION
# =====================================================

def get_db_connection():
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    return connection


# =====================================================
# DATABASE TABLES
# =====================================================

def initialize_database():
    connection = get_db_connection()
    cursor = connection.cursor()

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS documents (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            filename TEXT NOT NULL,
            saved_as TEXT UNIQUE NOT NULL,
            size_bytes INTEGER,
            uploaded_at TEXT,
            summary TEXT,
            status TEXT
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS activity_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_name TEXT,
            question TEXT NOT NULL,
            answer TEXT NOT NULL,
            created_at TEXT
        )
    """)

    connection.commit()
    connection.close()


initialize_database()


# =====================================================
# REQUEST MODELS
# =====================================================

class SummaryRequest(BaseModel):
    filenames: list[str]


class AskRequest(BaseModel):
    question: str
    user_name: str = "Employee"


# =====================================================
# CORS
# =====================================================

origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173"
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)


# =====================================================
# HOME API
# =====================================================

@app.get("/")
def home():
    return {
        "message": "Local AI RAG Agent Backend is Running!"
    }


# =====================================================
# FILE VALIDATION
# =====================================================

def validate_filename(filename):
    if not filename:
        raise HTTPException(
            status_code=400,
            detail="Filename is required."
        )

    if Path(filename).name != filename:
        raise HTTPException(
            status_code=400,
            detail="Invalid filename."
        )

    extension = Path(filename).suffix.lower()

    if extension not in SUPPORTED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format: {extension}"
        )

    return extension


# =====================================================
# MULTIPLE FILE UPLOAD
# =====================================================

@app.post("/upload")
async def upload_files(files: list[UploadFile] = File(...)):

    if not files:
        raise HTTPException(
            status_code=400,
            detail="Please select at least one file."
        )

    uploaded_files = []

    for file in files:

        try:
            original_filename = Path(file.filename or "").name
            extension = validate_filename(original_filename)

            file_content = await file.read()

            if not file_content:
                raise ValueError("Empty files cannot be uploaded.")

            if len(file_content) > MAX_FILE_SIZE:
                raise ValueError(
                    "File size exceeds the 25 MB limit."
                )

            # Basic PDF validation
            if extension == ".pdf":
                if not file_content.startswith(b"%PDF-"):
                    raise ValueError("Invalid PDF file.")

            # Unique filename while preserving extension
            unique_name = f"{uuid4().hex}{extension}"
            file_path = UPLOAD_DIR / unique_name

            file_path.write_bytes(file_content)

            connection = get_db_connection()
            cursor = connection.cursor()

            cursor.execute("""
                INSERT INTO documents
                (filename, saved_as, size_bytes, uploaded_at, status)
                VALUES (?, ?, ?, ?, ?)
            """, (
                original_filename,
                unique_name,
                len(file_content),
                datetime.now(timezone.utc).isoformat(),
                "Uploaded"
            ))

            document_id = cursor.lastrowid

            connection.commit()
            connection.close()

            # Index document in ChromaDB
            try:
                index_result = index_document(unique_name)

                status = (
                    "Uploaded and indexed successfully"
                )

                indexed_chunks = index_result["total_chunks"]

            except Exception as error:
                status = f"Uploaded, but indexing failed: {str(error)}"
                indexed_chunks = 0

            connection = get_db_connection()

            connection.execute("""
                UPDATE documents
                SET status = ?
                WHERE id = ?
            """, (status, document_id))

            connection.commit()
            connection.close()

            uploaded_files.append({
                "id": document_id,
                "filename": original_filename,
                "saved_as": unique_name,
                "size_bytes": len(file_content),
                "total_chunks": indexed_chunks,
                "status": status
            })

        except Exception as error:

            uploaded_files.append({
                "filename": file.filename,
                "status": "Upload failed",
                "error": str(error)
            })

    successful = sum(
        1 for item in uploaded_files
        if item["status"] == "Uploaded and indexed successfully"
    )

    return {
        "message": "File upload processing completed!",
        "total_files": len(uploaded_files),
        "successful_files": successful,
        "failed_files": len(uploaded_files) - successful,
        "files": uploaded_files
    }


# =====================================================
# GET ALL DOCUMENTS
# =====================================================

@app.get("/documents")
def get_documents():

    connection = get_db_connection()

    cursor = connection.cursor()

    cursor.execute("""
        SELECT *
        FROM documents
        ORDER BY id DESC
    """)

    documents = [
        dict(row)
        for row in cursor.fetchall()
    ]

    connection.close()

    return {
        "total_files": len(documents),
        "documents": documents
    }


# =====================================================
# OPEN / VIEW DOCUMENT
# =====================================================

@app.get("/documents/{document_id}/file")
def open_document(document_id: int):

    connection = get_db_connection()

    cursor = connection.cursor()

    cursor.execute("""
        SELECT *
        FROM documents
        WHERE id = ?
    """, (document_id,))

    document = cursor.fetchone()
    connection.close()

    if document is None:
        raise HTTPException(
            status_code=404,
            detail="Document not found."
        )

    file_path = (UPLOAD_DIR / document["saved_as"]).resolve()

    if file_path.parent != UPLOAD_DIR.resolve():
        raise HTTPException(
            status_code=400,
            detail="Invalid file path."
        )

    if not file_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="File not found on server."
        )

    media_type = (
        mimetypes.guess_type(document["filename"])[0]
        or "application/octet-stream"
    )

    return FileResponse(
        path=file_path,
        media_type=media_type,
        filename=document["filename"],
        content_disposition_type="inline"
    )


# =====================================================
# DELETE DOCUMENT
# =====================================================

@app.delete("/documents/{document_id}")
def delete_document(document_id: int):

    connection = get_db_connection()
    cursor = connection.cursor()

    cursor.execute("""
        SELECT *
        FROM documents
        WHERE id = ?
    """, (document_id,))

    document = cursor.fetchone()

    if document is None:
        connection.close()

        raise HTTPException(
            status_code=404,
            detail="Document not found."
        )

    filename = document["saved_as"]
    file_path = (UPLOAD_DIR / filename).resolve()

    try:
        delete_document_from_vector_store(filename)

        if file_path.parent != UPLOAD_DIR.resolve():
            raise ValueError("Invalid file path.")

        if file_path.is_file():
            file_path.unlink()

        cursor.execute("""
            DELETE FROM documents
            WHERE id = ?
        """, (document_id,))

        connection.commit()

    except Exception as error:
        connection.close()

        raise HTTPException(
            status_code=500,
            detail=str(error)
        )

    connection.close()

    return {
        "message": "Document deleted successfully.",
        "deleted_file": filename
    }


# =====================================================
# EXTRACT TEXT FROM ALL DOCUMENTS
# =====================================================

@app.get("/extract-text")
def extract_text():

    try:
        results = extract_multiple_pdf_text()

        return {
            "message": "Document text extraction completed!",
            "total_files": len(results),
            "results": results
        }

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=str(error)
        )


# =====================================================
# EXTRACT SELECTED DOCUMENTS
# =====================================================

@app.post("/extract-selected-text")
def extract_selected_text(filenames: list[str]):

    try:
        for filename in filenames:
            validate_filename(filename)

        results = extract_multiple_pdf_text(filenames)

        return {
            "message": "Selected document extraction completed!",
            "total_files": len(results),
            "results": results
        }

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=str(error)
        )


# =====================================================
# DOCUMENT CHUNKING
# =====================================================

@app.get("/chunk-text")
def chunk_text():

    try:
        results = chunk_pdf_text()

        return {
            "message": "Document chunking completed!",
            "total_files": len(results),
            "results": results
        }

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=str(error)
        )


# =====================================================
# GENERATE DOCUMENT SUMMARIES
# =====================================================

@app.post("/summarize-pdfs")
def summarize_pdfs(request: SummaryRequest):

    filenames = request.filenames

    if not filenames:
        raise HTTPException(
            status_code=400,
            detail="Please provide at least one filename."
        )

    for filename in filenames:

        validate_filename(filename)

        if not (UPLOAD_DIR / filename).is_file():
            raise HTTPException(
                status_code=404,
                detail=f"Document not found: {filename}"
            )

    results = summarize_multiple_documents(filenames)

    connection = get_db_connection()

    for result in results:

        if result.get("summary"):

            connection.execute("""
                UPDATE documents
                SET summary = ?, status = ?
                WHERE saved_as = ?
            """, (
                result["summary"],
                "Summary generated successfully",
                result["filename"]
            ))

    connection.commit()
    connection.close()

    return {
        "message": "Document summary processing completed!",
        "total_files": len(results),
        "files": results
    }


# =====================================================
# ASK AI USING DOCUMENT KNOWLEDGE
# =====================================================



@app.post("/ask")
async def ask_ai(request: Request):

    content_type = request.headers.get("content-type", "")
    attachment_documents = []
    request_id = ""

    try:

        # MULTIPART REQUEST

        if "multipart/form-data" in content_type:

            form = await request.form()

            question = str(
                form.get("question", "")
            ).strip()

            user_name = str(
                form.get("user_name", "Employee")
            ).strip()

            request_id = str(
                form.get("request_id", "")
            ).strip()

            files = form.getlist("files")

            if not question:
                raise HTTPException(
                    status_code=400,
                    detail="Please enter a question."
                )

            for file in files:
                if not hasattr(file, "read") or not getattr(file, "filename", None):
                    continue

                filename = Path(file.filename or "").name
                extension = Path(filename).suffix.lower()

                if extension not in SUPPORTED_EXTENSIONS:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Unsupported attachment: {filename}"
                    )

                file_content = await file.read()

                if not file_content:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Empty attachment: {filename}"
                    )

                if len(file_content) > MAX_FILE_SIZE:
                    raise HTTPException(
                        status_code=400,
                        detail=f"File exceeds 25 MB: {filename}"
                    )

                extracted_documents = extract_attachment_text(
                    filename,
                    file_content
                )

                attachment_documents.extend(
                    extracted_documents
                )

        # NORMAL JSON REQUEST

        else:

            data = await request.json()

            question = str(
                data.get("question", "")
            ).strip()

            user_name = str(
                data.get("user_name", "Employee")
            ).strip()

            request_id = str(
                data.get("request_id", "")
            ).strip()

            if not question:
                raise HTTPException(
                    status_code=400,
                    detail="Please enter a question."
                )

        # INITIALIZE PROGRESS

        if not request_id:
            request_id = str(uuid.uuid4())

        ASK_PROGRESS[request_id] = {
            "progress": 0,
            "message": "Starting..."
        }

        # PROGRESS CALLBACK

        def progress_callback(percent, message):

            ASK_PROGRESS[request_id] = {
                "progress": percent,
                "message": message
            }

        # GENERATE ANSWER

        result = await run_in_threadpool(
            answer_question,
            question,
            attachment_documents,
            progress_callback
        )

        answer = result["answer"]

        # SAVE ACTIVITY LOG

        connection = get_db_connection()

        connection.execute("""
            INSERT INTO activity_logs
            (user_name, question, answer, created_at)
            VALUES (?, ?, ?, ?)
        """, (
            user_name,
            question,
            answer,
            datetime.now(timezone.utc).isoformat()
        ))

        connection.commit()
        connection.close()

        # COMPLETE PROGRESS

        ASK_PROGRESS[request_id] = {
            "progress": 100,
            "message": "Answer completed!"
        }

        return {
            "request_id": request_id,
            "question": question,
            "answer": answer,
            "sources": result.get("sources", []),
            "answer_type": result.get(
                "answer_type",
                "document_based"
            )
        }

    except HTTPException:
        raise

    except Exception as error:

        print("Ask endpoint error:", error)

        if request_id:
            ASK_PROGRESS[request_id] = {
                "progress": -1,
                "message": "Something went wrong."
            }

        raise HTTPException(
            status_code=500,
            detail="Unable to process your question or attachment."
        )

# =====================================================
# ADMIN ACTIVITY AND LOGS
# =====================================================

@app.get("/activity")
def get_activity():

    connection = get_db_connection()

    cursor = connection.cursor()

    cursor.execute("""
        SELECT *
        FROM activity_logs
        ORDER BY id DESC
    """)

    activities = [
        dict(row)
        for row in cursor.fetchall()
    ]

    connection.close()

    return {
        "total_activities": len(activities),
        "activities": activities
    }
