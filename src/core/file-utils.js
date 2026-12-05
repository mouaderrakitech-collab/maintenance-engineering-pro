export const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'text/plain',
  'text/csv',
  'text/markdown'
];

export const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

export function isValidFileType(mimeType) {
  return ALLOWED_MIME_TYPES.includes(mimeType);
}

export function isValidFileSize(size) {
  return size > 0 && size <= MAX_FILE_SIZE;
}

export function getFileExtension(mimeType) {
  const map = {
    'application/pdf': '.pdf',
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'text/plain': '.txt',
    'text/csv': '.csv',
    'text/markdown': '.md'
  };
  return map[mimeType] || '';
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function base64ToBlob(base64, mimeType) {
  const byteCharacters = atob(base64);
  const byteArrays = [];
  
  for (let offset = 0; offset < byteCharacters.length; offset += 512) {
    const slice = byteCharacters.slice(offset, offset + 512);
    const byteNumbers = new Array(slice.length);
    for (let i = 0; i < slice.length; i++) {
      byteNumbers[i] = slice.charCodeAt(i);
    }
    byteArrays.push(new Uint8Array(byteNumbers));
  }
  
  return new Blob(byteArrays, { type: mimeType });
}

export async function extractTextFromFile(base64, mimeType) {
  const blob = base64ToBlob(base64, mimeType);
  
  switch (mimeType) {
  case 'text/plain':
  case 'text/csv':
  case 'text/markdown':
    return blob.text();
    
  case 'application/pdf':
    return extractTextFromPDF(blob);
    
  case 'image/jpeg':
  case 'image/png':
    return extractTextFromImage(blob);
    
  default:
    throw new Error(`Unsupported file type for text extraction: ${mimeType}`);
  }
}

async function extractTextFromPDF(blob) {
  try {
    const pdfjsLib = await import('pdfjs-dist');
    const arrayBuffer = await blob.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    let text = '';
    
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      text += content.items.map(item => item.str).join(' ') + '\n';
    }
    
    return text.trim();
  } catch (error) {
    console.error('PDF text extraction failed:', error);
    throw new Error('Failed to extract text from PDF');
  }
}

async function extractTextFromImage(blob) {
  try {
    const Tesseract = await import('tesseract.js');
    const { data: { text } } = await Tesseract.recognize(blob, 'eng+fra');
    return text.trim();
  } catch (error) {
    console.error('Image text extraction failed:', error);
    throw new Error('Failed to extract text from image (OCR not available)');
  }
}