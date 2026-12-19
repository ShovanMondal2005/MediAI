from vector import summarize_multiple_pdfs

results = summarize_multiple_pdfs()

for pdf in results:

    print("\nPDF:", pdf["filename"])
    print("Status:", pdf["status"])

    if "summary" in pdf:
        print("\nAI Summary:")
        print(pdf["summary"])