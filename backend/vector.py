
from pathlib import Path
import io
import csv
import re
import unicodedata
import math
import fitz
import pytesseract
import tempfile
from PIL import Image
from docx import Document as WordDocument
from openpyxl import load_workbook
from pptx import Presentation

from langchain_core.documents import Document
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_ollama import OllamaLLM, OllamaEmbeddings
from langchain_chroma import Chroma


# =====================================================
# PROJECT PATHS
# =====================================================

BASE_DIR = Path(__file__).resolve().parent.parent
UPLOAD_DIR = BASE_DIR / "uploaded_pdfs"
CHROMA_DIR = BASE_DIR / "chroma_db"

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
CHROMA_DIR.mkdir(parents=True, exist_ok=True)


# =====================================================
# TESSERACT OCR CONFIGURATION
# =====================================================

TESSERACT_PATH = Path(
    r"C:\Program Files\Tesseract-OCR\tesseract.exe"
)

if TESSERACT_PATH.exists():
    pytesseract.pytesseract.tesseract_cmd = str(TESSERACT_PATH)

OCR_LANGUAGES = "eng+ben+hin"


# =====================================================
# SUPPORTED FILE TYPES
# =====================================================

SUPPORTED_EXTENSIONS = {
    ".pdf",
    ".docx",
    ".xlsx",
    ".pptx",
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
    ".bmp",
    ".tiff",
    ".tif",
    ".txt",
    ".csv"
}


# =====================================================
# TEXT SPLITTER
# =====================================================

text_splitter = RecursiveCharacterTextSplitter(
    chunk_size=1000,
    chunk_overlap=200
)


# =====================================================
# LOCAL OLLAMA EMBEDDINGS
# =====================================================

embeddings = OllamaEmbeddings(
    model="nomic-embed-text:latest"
)


# =====================================================
# CHROMADB CONNECTION
# =====================================================

def get_vector_store():

    return Chroma(
        collection_name="company_documents",
        embedding_function=embeddings,
        persist_directory=str(CHROMA_DIR)
    )


# =====================================================
# OCR IMAGE TEXT
# =====================================================

def extract_image_text(image_path):

    image = Image.open(image_path)
    image = image.convert("RGB")

    extracted_text = pytesseract.image_to_string(
        image,
        lang=OCR_LANGUAGES
    )

    return extracted_text.strip()


# =====================================================
# PDF TEXT EXTRACTION
# =====================================================

def extract_pdf_text(pdf_path):

    documents = []

    with fitz.open(pdf_path) as pdf:

        for page_number, page in enumerate(pdf):

            text = page.get_text("text").strip()

            if not text:

                pixmap = page.get_pixmap(
                    matrix=fitz.Matrix(2, 2),
                    alpha=False
                )

                image = Image.open(
                    io.BytesIO(pixmap.tobytes("png"))
                )

                text = pytesseract.image_to_string(
                    image,
                    lang=OCR_LANGUAGES
                ).strip()

            if text:

                documents.append(
                    Document(
                        page_content=text,
                        metadata={
                            "page": page_number + 1
                        }
                    )
                )

    return documents


# =====================================================
# WORD DOCUMENT EXTRACTION
# =====================================================

def extract_word_text(file_path):

    word = WordDocument(file_path)

    text_parts = []

    for paragraph in word.paragraphs:

        if paragraph.text.strip():
            text_parts.append(paragraph.text)

    for table in word.tables:

        for row in table.rows:

            row_text = " | ".join(
                cell.text.strip()
                for cell in row.cells
            )

            if row_text.strip():
                text_parts.append(row_text)

    full_text = "\n".join(text_parts)

    return [
        Document(
            page_content=full_text,
            metadata={"page": 1}
        )
    ] if full_text.strip() else []


# =====================================================
# EXCEL DOCUMENT EXTRACTION
# =====================================================

def extract_excel_text(file_path):

    workbook = load_workbook(
        file_path,
        read_only=True,
        data_only=True
    )

    documents = []

    try:

        for sheet in workbook.worksheets:

            text_parts = [
                f"Sheet: {sheet.title}"
            ]

            for row in sheet.iter_rows(values_only=True):

                values = [
                    str(value)
                    for value in row
                    if value is not None
                ]

                if values:
                    text_parts.append(" | ".join(values))

            full_text = "\n".join(text_parts)

            if full_text.strip():

                documents.append(
                    Document(
                        page_content=full_text,
                        metadata={
                            "sheet": sheet.title
                        }
                    )
                )

    finally:
        workbook.close()

    return documents


# =====================================================
# POWERPOINT DOCUMENT EXTRACTION
# =====================================================

def extract_powerpoint_text(file_path):

    presentation = Presentation(file_path)

    documents = []

    for slide_number, slide in enumerate(
        presentation.slides,
        start=1
    ):

        text_parts = []

        for shape in slide.shapes:

            if shape.has_text_frame:

                if shape.text.strip():
                    text_parts.append(shape.text)

            if shape.has_table:

                for row in shape.table.rows:

                    row_text = " | ".join(
                        cell.text.strip()
                        for cell in row.cells
                    )

                    text_parts.append(row_text)

        full_text = "\n".join(text_parts)

        if full_text.strip():

            documents.append(
                Document(
                    page_content=full_text,
                    metadata={
                        "slide": slide_number
                    }
                )
            )

    return documents


# =====================================================
# TEXT FILE EXTRACTION
# =====================================================

def extract_text_file(file_path):

    text = file_path.read_text(
        encoding="utf-8-sig",
        errors="replace"
    )

    return [
        Document(
            page_content=text,
            metadata={"page": 1}
        )
    ] if text.strip() else []


# =====================================================
# CSV FILE EXTRACTION
# =====================================================

def extract_csv_text(file_path):

    text_parts = []

    with open(
        file_path,
        "r",
        encoding="utf-8-sig",
        errors="replace",
        newline=""
    ) as csv_file:

        reader = csv.reader(csv_file)

        for row in reader:

            if row:
                text_parts.append(" | ".join(row))

    full_text = "\n".join(text_parts)

    return [
        Document(
            page_content=full_text,
            metadata={"page": 1}
        )
    ] if full_text.strip() else []


# =====================================================
# UNIVERSAL DOCUMENT EXTRACTION
# =====================================================

def extract_document_text(filename):

    file_path = UPLOAD_DIR / filename

    if not file_path.is_file():
        raise FileNotFoundError(
            f"File not found: {filename}"
        )

    extension = file_path.suffix.lower()

    if extension not in SUPPORTED_EXTENSIONS:
        raise ValueError(
            f"Unsupported file format: {extension}"
        )

    if extension == ".pdf":
        return extract_pdf_text(file_path)

    elif extension == ".docx":
        return extract_word_text(file_path)

    elif extension == ".xlsx":
        return extract_excel_text(file_path)

    elif extension == ".pptx":
        return extract_powerpoint_text(file_path)

    elif extension in {
        ".jpg", ".jpeg", ".png", ".webp",
        ".bmp", ".tiff", ".tif"
    }:

        text = extract_image_text(file_path)

        return [
            Document(
                page_content=text,
                metadata={"page": 1}
            )
        ] if text else []

    elif extension == ".txt":
        return extract_text_file(file_path)

    elif extension == ".csv":
        return extract_csv_text(file_path)

    return []


# =====================================================
# TEMPORARY ATTACHMENT TEXT EXTRACTION
# =====================================================

def extract_attachment_text(filename, file_content):

    original_filename = Path(filename).name
    extension = Path(original_filename).suffix.lower()

    if extension not in SUPPORTED_EXTENSIONS:
        raise ValueError(
            f"Unsupported attachment format: {extension}"
        )

    if not file_content:
        raise ValueError("The attached file is empty.")

    documents = []

    # Temporary directory outside the project Knowledge Base.
    # Files are automatically removed after processing.

    with tempfile.TemporaryDirectory(
        prefix="local_ai_attachment_"
    ) as temporary_directory:

        temporary_path = (
            Path(temporary_directory) / original_filename
        )

        temporary_path.write_bytes(file_content)

        if extension == ".pdf":
            documents = extract_pdf_text(temporary_path)

        elif extension == ".docx":
            documents = extract_word_text(temporary_path)

        elif extension == ".xlsx":
            documents = extract_excel_text(temporary_path)

        elif extension == ".pptx":
            documents = extract_powerpoint_text(temporary_path)

        elif extension in {
            ".jpg", ".jpeg", ".png", ".webp",
            ".bmp", ".tiff", ".tif"
        }:
            text = extract_image_text(temporary_path)

            if text:
                documents = [
                    Document(
                        page_content=text,
                        metadata={"page": 1}
                    )
                ]

        elif extension == ".txt":
            documents = extract_text_file(temporary_path)

        elif extension == ".csv":
            documents = extract_csv_text(temporary_path)

    if not documents:
        raise ValueError(
            "No readable text found in the attached file."
        )

    # Mark these documents as temporary attachments.
    for document in documents:
        document.metadata["source"] = (
            f"attachment:{original_filename}"
        )
        document.metadata["is_attachment"] = True

    return documents

# =====================================================
# EXTRACT MULTIPLE DOCUMENTS
# =====================================================

def extract_multiple_pdf_text(filenames=None):

    if filenames is None:

        files = [
            file.name
            for file in UPLOAD_DIR.iterdir()
            if file.is_file()
            and file.suffix.lower() in SUPPORTED_EXTENSIONS
        ]

    else:
        files = filenames

    results = []

    for filename in files:

        try:

            documents = extract_document_text(filename)

            extracted_text = "\n\n".join(
                document.page_content
                for document in documents
            )

            results.append({
                "filename": filename,
                "total_pages": len(documents),
                "extracted_text": extracted_text,
                "status": "Success" if extracted_text.strip()
                          else "No readable text found"
            })

        except Exception as error:

            results.append({
                "filename": filename,
                "extracted_text": "",
                "status": "Failed",
                "error": str(error)
            })

    return results


# =====================================================
# CREATE DOCUMENT CHUNKS
# =====================================================

def chunk_pdf_text(filenames=None):

    extraction_results = extract_multiple_pdf_text(
        filenames
    )

    results = []

    for item in extraction_results:

        if item["status"] != "Success":
            results.append(item)
            continue

        chunks = text_splitter.split_text(
            item["extracted_text"]
        )

        results.append({
            "filename": item["filename"],
            "total_chunks": len(chunks),
            "chunks": chunks,
            "status": "Chunking successful"
        })

    return results


# =====================================================
# INDEX DOCUMENT IN CHROMADB
# =====================================================

def index_pdf(filename):

    documents = extract_document_text(filename)

    if not documents:
        raise ValueError(
            "No readable text found in this document."
        )

    chunks = text_splitter.split_documents(
        documents
    )

    if not chunks:
        raise ValueError(
            "Document could not be divided into chunks."
        )

    store = get_vector_store()

    store.delete(
        where={"source": filename}
    )

    texts = []
    metadatas = []
    ids = []

    for index, chunk in enumerate(chunks):

        texts.append(chunk.page_content)

        metadata = dict(chunk.metadata)

        metadata["source"] = filename
        metadata["chunk_index"] = index
        metadata["file_type"] = Path(filename).suffix.lower()

        metadatas.append(metadata)

        ids.append(
            f"{filename}_{index}"
        )

    store.add_texts(
        texts=texts,
        metadatas=metadatas,
        ids=ids
    )

    return {
        "filename": filename,
        "total_chunks": len(chunks),
        "status": "Indexed successfully"
    }


def index_document(filename):

    return index_pdf(filename)


# =====================================================
# DELETE DOCUMENT FROM CHROMADB
# =====================================================

def delete_pdf_from_vector_store(filename):

    store = get_vector_store()

    store.delete(
        where={"source": filename}
    )

    return True


def delete_document_from_vector_store(filename):

    return delete_pdf_from_vector_store(filename)


# =====================================================
# NORMALIZE TEXT FOR NAME MATCHING
# =====================================================

from difflib import SequenceMatcher


def normalize_text(text):

    text = unicodedata.normalize("NFKC", str(text))
    text = text.casefold()
    text = re.sub(r"[^\w\s]", " ", text)

    return " ".join(text.split())


# =====================================================
# FUZZY NAME MATCHING
# =====================================================

def calculate_name_similarity(entity, document_text):

    entity = normalize_text(entity)
    document_text = normalize_text(document_text)

    if not entity or not document_text:
        return 0.0

    # Exact match
    if entity in document_text:
        return 1.0

    entity_words = entity.split()
    document_words = document_text.split()

    if not entity_words or not document_words:
        return 0.0

    entity_length = len(entity_words)
    best_score = 0.0

    # Compare name with nearby word combinations.
    for window_size in range(
        max(1, entity_length - 1),
        entity_length + 2
    ):

        for index in range(
            len(document_words) - window_size + 1
        ):

            window = " ".join(
                document_words[index:index + window_size]
            )

            score = SequenceMatcher(
                None,
                entity,
                window
            ).ratio()

            best_score = max(best_score, score)

    return best_score


# =====================================================
# EXTRACT PERSON NAME FROM QUESTION
# =====================================================

def extract_question_entities(question, english_question, llm):

    prompt = f"""
Find only the name of a specific person explicitly
mentioned in the user's question.

Rules:
1. Return only actual person names.
2. Do not return topics, skills, technologies,
   organizations or general concepts.
3. Do not invent a name.
4. If no person's name is mentioned, return NONE.
5. Return one person name per line.

Question:
{question}

English translation:
{english_question}

Person names:
"""

    try:

        result = llm.invoke(prompt).strip()

        if not result or result.upper() == "NONE":
            return []

        entities = []

        for line in result.splitlines():

            line = re.sub(
                r"^[\d\-\*\.\s]+",
                "",
                line
            ).strip()

            line = re.sub(
                r"^(name|person)\s*:\s*",
                "",
                line,
                flags=re.IGNORECASE
            ).strip()

            if (
                line
                and line.upper() != "NONE"
                and len(line) >= 3
            ):
                entities.append(line)

        return list(dict.fromkeys(entities))[:3]

    except Exception as error:

        print(f"Entity extraction error: {error}")
        return []


# =====================================================
# FIND DOCUMENTS MATCHING A PERSON'S NAME
# =====================================================

def find_entity_sources(store, entities):

    if not entities:
        return []

    try:

        collection_data = store.get(
            include=["documents", "metadatas"]
        )

        documents = collection_data.get("documents") or []
        metadatas = collection_data.get("metadatas") or []

        # Combine all chunks belonging to the same document.
        source_texts = {}

        for document_text, metadata in zip(
            documents,
            metadatas
        ):

            if not metadata:
                continue

            source = metadata.get("source")

            if not source:
                continue

            source_texts.setdefault(source, [])
            source_texts[source].append(document_text or "")

        matching_sources = []

        for source, chunks in source_texts.items():

            full_document_text = " ".join(chunks)

            # All explicitly mentioned person names must match.
            entity_scores = [
                calculate_name_similarity(
                    entity,
                    full_document_text
                )
                for entity in entities
            ]

            if entity_scores and all(
                score >= 0.88 for score in entity_scores
            ):

                matching_sources.append(source)

        return matching_sources

    except Exception as error:

        print(f"Entity source search error: {error}")
        return []


# =====================================================
# RETRIEVE RELEVANT DOCUMENT CHUNKS
# =====================================================

def retrieve_relevant_documents(
    store,
    search_queries,
    source_filter=None
):

    all_results = {}

    for search_query in search_queries:

        if not search_query:
            continue

        try:

            search_results = (
                store.similarity_search_with_relevance_scores(
                    search_query,
                    k=10,
                    filter=(
                        {"source": {"$in": source_filter}}
                        if source_filter
                        else None
                    )
                )
            )

            for document, score in search_results:

                source = document.metadata.get(
                    "source",
                    "Unknown"
                )

                chunk_index = document.metadata.get(
                    "chunk_index",
                    -1
                )

                unique_key = (
                    source,
                    chunk_index,
                    document.page_content
                )

                if (
                    unique_key not in all_results
                    or score > all_results[unique_key][1]
                ):

                    all_results[unique_key] = (
                        document,
                        score
                    )

        except Exception as error:

            print(f"Document retrieval error: {error}")

    return sorted(
        all_results.values(),
        key=lambda item: item[1],
        reverse=True
    )


# =====================================================
# RETRIEVE RELEVANT TEMPORARY ATTACHMENT CHUNKS
# =====================================================

def retrieve_attachment_documents(
    attachment_documents,
    search_queries,
    source_filter=None
):

    if not attachment_documents:
        return []

    # Split temporary attachment text into chunks.
    chunks = text_splitter.split_documents(
        attachment_documents
    )

    if not chunks:
        return []

    try:
        # Generate embeddings for attachment chunks.
        chunk_embeddings = embeddings.embed_documents(
            [chunk.page_content for chunk in chunks]
        )

        all_results = {}

        for search_query in search_queries:

            if not search_query:
                continue

            query_embedding = embeddings.embed_query(
                search_query
            )

            for document, document_embedding in zip(
                chunks,
                chunk_embeddings
            ):

                source = document.metadata.get(
                    "source",
                    "Unknown"
                )

                if (
                    source_filter
                    and source not in source_filter
                ):
                    continue

                dot_product = sum(
                    a * b
                    for a, b in zip(
                        query_embedding,
                        document_embedding
                    )
                )

                query_norm = math.sqrt(
                    sum(value * value for value in query_embedding)
                )

                document_norm = math.sqrt(
                    sum(value * value for value in document_embedding)
                )

                if not query_norm or not document_norm:
                    continue

                score = dot_product / (
                    query_norm * document_norm
                )

                key = (
                    source,
                    document.page_content
                )

                if (
                    key not in all_results
                    or score > all_results[key][1]
                ):
                    all_results[key] = (
                        document,
                        score
                    )

        return sorted(
            all_results.values(),
            key=lambda item: item[1],
            reverse=True
        )

    except Exception as error:

        print(
            f"Attachment retrieval error: {error}"
        )

        return []

# =====================================================
# LANGUAGE INSTRUCTIONS
# =====================================================

def get_language_instructions(language):

    instructions = {

        "ENGLISH":
            "Answer only in simple English.",

        "BENGALI":
            "Answer only in simple Bengali using Bengali script.",

        "BANGLISH":
            "Answer only in simple Banglish using English letters.",

        "HINDI":
            "Answer only in simple Hindi using Devanagari script.",

        "HINGLISH":
            "Answer only in simple Hinglish using English letters."
    }

    return instructions.get(
        language,
        instructions["ENGLISH"]
    )


# =====================================================
# GENERAL KNOWLEDGE FALLBACK
# =====================================================

def generate_general_answer(
    llm,
    question,
    detected_language
):

    prompt = f"""
You are a helpful and careful assistant.

The uploaded documents did not provide sufficiently
relevant information for this question.

Answer using your general knowledge.

Rules:
1. Give a clear, useful and well-organized answer.
2. Explain difficult concepts in simple language.
3. Do not pretend that general knowledge came from
   an uploaded document.
4. Do not invent facts.
5. If you are uncertain, say so.

Language:
{get_language_instructions(detected_language)}

Medical safety:
1. Do not diagnose the user.
2. Never invent medicine names or dosages.
3. Do not prescribe or recommend changing medicines.
4. Explain general medical information cautiously.
5. For personal treatment decisions, recommend
   consulting a qualified doctor or pharmacist.
6. For urgent symptoms, recommend prompt medical care.

User question:
{question}

Answer:
"""

    return llm.invoke(prompt).strip()


# =====================================================
# ASK QUESTIONS USING SMART DOCUMENT RAG
# =====================================================

def answer_question(
    question,
    attachment_documents=None,
    progress_callback=None
):
    def update_progress(percent, message):

        if progress_callback:
            try:
                progress_callback(percent, message)
            except Exception as error:
                print("Progress update error:", error)
    store = get_vector_store()

    llm = OllamaLLM(
        model="llama3.2:3b",
        temperature=0.1
    )
    
    # -------------------------------------------------
    # STEP 1: DETECT LANGUAGE
    # -------------------------------------------------
    update_progress(5, "Understanding your question...")
    language_prompt = f"""
Identify the language and writing style of this question.

Choose exactly ONE:
ENGLISH
BENGALI
BANGLISH
HINDI
HINGLISH

Return only the label.

Question:
{question}

Language:
"""

    try:

        detected_language = llm.invoke(
            language_prompt
        ).strip().upper()

    except Exception:

        detected_language = "ENGLISH"

    allowed_languages = [
        "ENGLISH",
        "BENGALI",
        "BANGLISH",
        "HINDI",
        "HINGLISH"
    ]

    if detected_language not in allowed_languages:
        detected_language = "ENGLISH"
    update_progress(15, "Detecting question language...")
    # -------------------------------------------------
    # STEP 2: TRANSLATE QUESTION
    # -------------------------------------------------
    
    translation_prompt = f"""
Translate this question into clear English
for searching uploaded documents.

Rules:
1. If already English, return unchanged.
2. Understand Bengali, Banglish, Hindi and Hinglish.
3. Preserve person names, numbers and technical terms.
4. Do not answer the question.
5. Return only the translation.

Question:
{question}

English translation:
"""

    try:

        english_question = llm.invoke(
            translation_prompt
        ).strip()

        if not english_question:
            english_question = question

    except Exception:

        english_question = question
    update_progress(25, "Understanding names and keywords...")
    # -------------------------------------------------
    # STEP 3: DETECT PERSON NAMES
    # -------------------------------------------------

    entities = extract_question_entities(
        question,
        english_question,
        llm
    )

    print("Detected person names:", entities)
    update_progress(35, "Finding matching documents...")
    # -------------------------------------------------
    # STEP 4: FIND MATCHING DOCUMENTS
    # -------------------------------------------------

   
    matching_sources = find_entity_sources(
        store,
        entities
    )

    # Also check temporary attachments for person names.
    if entities and attachment_documents:

        attachment_sources = {}

        for document in attachment_documents:

            source = document.metadata.get("source")

            if source:
                attachment_sources.setdefault(source, [])
                attachment_sources[source].append(
                    document.page_content
                )

        for source, chunks in attachment_sources.items():

            full_text = " ".join(chunks)

            scores = [
                calculate_name_similarity(entity, full_text)
                for entity in entities
            ]

            if scores and all(score >= 0.88 for score in scores):
                matching_sources.append(source)

        matching_sources = list(dict.fromkeys(matching_sources))

    print("Matching sources:", matching_sources)

    # Never answer about a named person using
    # another person's document or general assumptions.
    if entities and not matching_sources:
        update_progress(100, "Answer completed!")
        return {
            "answer": (
                "I could not find a sufficiently matching "
                "document for the specified person's name. "
                "Please check the spelling or upload the "
                "relevant document."
            ),
            "sources": []
        }
    update_progress(50, "Searching the Knowledge Base and attachments...")
    # STEP 5: SEARCH DOCUMENTS
    search_queries = list(dict.fromkeys([
        question,
        english_question
    ]))

    # Search permanent Knowledge Base.
    ranked_results = retrieve_relevant_documents(
        store,
        search_queries,
        matching_sources if entities else None
    )
    print("\n========== SEARCH QUERY DEBUG ==========")
    print("Search queries:", search_queries)
    print("Matching sources:", matching_sources)
    print("Entities:", entities)
    print("Attachment documents:", len(attachment_documents or []))
    print("========================================")
    # Search temporary attachments.
    attachment_results = retrieve_attachment_documents(
        attachment_documents or [],
        search_queries,
        matching_sources if entities else None
    )

    print("\n========== ATTACHMENT DEBUG ==========")
    print("Attachment documents received:", len(attachment_documents or []))

    for index, document in enumerate(attachment_documents or []):
        print(
            f"Extracted document {index + 1}:",
            "Source:", document.metadata.get("source"),
            "Characters:", len(document.page_content),
            "Preview:", document.page_content[:200]
        )

    print("\nAttachment search results:", len(attachment_results))

    for index, (document, score) in enumerate(attachment_results[:10]):
        print(f"\nResult {index + 1}")
        print("Similarity:", round(score, 4))
        print("Source:", document.metadata.get("source"))
        print("Text:", document.page_content[:300])

    print("========== DEBUG END ==========\n")


    # Combine both search results.
    ranked_results.extend(attachment_results)

    # Remove duplicate chunks and sort by relevance.
    unique_results = {}

    for document, score in ranked_results:

        key = (
            document.metadata.get("source", "Unknown"),
            document.page_content
        )

        if (
            key not in unique_results
            or score > unique_results[key][1]
        ):
            unique_results[key] = (document, score)

    ranked_results = sorted(
        unique_results.values(),
        key=lambda item: item[1],
        reverse=True
    )
    update_progress(70, "Checking relevant information...")
    # STEP 6: FILTER RELEVANT CHUNKS
    relevant_documents = [
        document
        for document, score in ranked_results
        if score >= 0.30
    ]

    relevant_documents = relevant_documents[:6]

    # -------------------------------------------------
    # STEP 7: NO RELEVANT DOCUMENT FOUND
    # -------------------------------------------------

    if not relevant_documents:

        # If a person was named, do not use another
        # source or general knowledge to guess about them.

        if entities:
            update_progress(100, "Answer completed!")
            return {
                "answer": (
                    "I found a document matching the person's "
                    "name, but could not find enough relevant "
                    "information to answer this question."
                ),
                "sources": matching_sources
            }

        # For ordinary questions, use Ollama's knowledge.

        general_answer = generate_general_answer(
            llm,
            question,
            detected_language
        )
        update_progress(100, "Answer completed!")
        return {
            "answer": general_answer,
            "sources": [],
            "answer_type": "general_knowledge"
        }
    update_progress(80, "Preparing document information...")
    # -------------------------------------------------
    # STEP 8: PREPARE DOCUMENT CONTEXT
    # -------------------------------------------------

    context_parts = []
    sources = []

    for document in relevant_documents:

        source = document.metadata.get(
            "source",
            "Unknown"
        )

        sources.append(source)

        context_parts.append(
            f"""
SOURCE DOCUMENT: {source}

DOCUMENT CONTENT:
{document.page_content}
"""
        )

    context = "\n\n".join(context_parts)

    sources = list(dict.fromkeys(sources))
    update_progress(85, "Generating your answer...")
    # -------------------------------------------------
    # STEP 9: GENERATE A WELL-EXPLAINED ANSWER
    # -------------------------------------------------

    prompt = f"""
You are an intelligent document-reading assistant.

Read and understand the supplied document context.
Then answer the user's question clearly and naturally.

LANGUAGE:
{get_language_instructions(detected_language)}

DOCUMENT RULES:

1. The uploaded document is the primary source
   for facts about its subject.
2. Read all supplied relevant sections carefully.
3. Combine related information from different chunks
   when necessary.
4. Do not simply copy the document word for word.
   Explain the information in your own clear language.
5. Organize the answer with headings or bullet points
   when useful.
6. Never mix information about different people.
7. Never invent names, skills, qualifications,
   dates, numbers or document facts.
8. If the document does not contain a specific detail,
   clearly say that it was not mentioned.

GENERAL KNOWLEDGE AND EXPLANATION:

1. You may use your general knowledge to explain
   concepts and make the document easier to understand.
2. Do not present general knowledge as a fact
   stated in the document.
3. If you add useful information from general knowledge,
   put it under a separate heading such as
   "Additional explanation" or its equivalent
   in the requested language.
4. Keep document facts and additional explanations
   clearly separate.

MEDICAL SAFETY:

1. Never invent medicine names or dosages.
2. Preserve medicine names, numbers and frequency
   exactly as written in the document.
3. Never guess unclear prescription handwriting.
4. Do not diagnose a disease.
5. Do not recommend changing medicines.
6. For personal treatment decisions, recommend
   a qualified doctor or pharmacist.

DOCUMENT CONTEXT:
{context}

USER QUESTION:
{question}

First explain what the document says.
Then, if useful, provide a separate additional explanation.

Answer:
"""

    response = llm.invoke(prompt).strip()
    update_progress(100, "Answer completed!")
    return {
        "answer": response,
        "sources": sources,
        "answer_type": "document_based"
    }



# =====================================================
# GENERATE DOCUMENT SUMMARY
# =====================================================

def generate_pdf_summary(chunks):

    llm = OllamaLLM(
        model="llama3.2:3b",
        temperature=0.3
    )

    chunk_summaries = []

    for index, chunk in enumerate(chunks):

        prompt = f"""
You are an expert document summarizer.

Summarize the following text in 2-3 sentences.
Include only important information.

Text:
{chunk}

Summary:
"""

        response = llm.invoke(prompt)

        chunk_summaries.append(response)

        print(
            f"Chunk {index + 1}/{len(chunks)} summarized."
        )

    combined_summaries = "\n\n".join(
        chunk_summaries
    )

    final_prompt = f"""
You are an expert document summarizer.

Read the following summaries and create one
clear, informative abstract-style summary.

Include:
1. Main topic of the document
2. Important objectives
3. Key concepts and findings
4. Overall conclusion

Write in simple, professional English.
Avoid unnecessary repetition.

Document Summaries:
{combined_summaries}

Final Summary:
"""

    return llm.invoke(final_prompt)


# =====================================================
# GENERATE SUMMARIES FOR MULTIPLE DOCUMENTS
# =====================================================

def summarize_multiple_pdfs(filenames=None):

    chunk_results = chunk_pdf_text(filenames)

    results = []

    for item in chunk_results:

        if item["status"] != "Chunking successful":

            results.append(item)
            continue

        try:

            summary = generate_pdf_summary(
                item["chunks"]
            )

            results.append({
                "filename": item["filename"],
                "total_chunks": item["total_chunks"],
                "summary": summary,
                "status": "Summary generated successfully"
            })

        except Exception as error:

            results.append({
                "filename": item["filename"],
                "status": "Summary generation failed",
                "error": str(error)
            })

    return results


def summarize_multiple_documents(filenames=None):

    return summarize_multiple_pdfs(filenames)
