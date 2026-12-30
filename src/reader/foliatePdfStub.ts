export async function makePDF(): Promise<never> {
  throw new Error(
    'PDF files are rendered directly by Sanctum PdfReader (pdfjs-dist) rather than foliate-js.',
  )
}
