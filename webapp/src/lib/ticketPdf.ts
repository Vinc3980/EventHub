/**
 * Client-side ticket PDF export.
 *
 * Captures each rendered `.ticket-card` element with html2canvas and places
 * exactly one ticket on each A4 page, scaled to fit inside the page margins
 * without stretching or splitting.
 */
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;
export const PDF_MARGIN_MM = 10;

export interface FittedImage {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Fit an image (in pixels) inside an A4 page with equal margins, preserving aspect ratio. */
export function fitTicketImage(
  pixelWidth: number,
  pixelHeight: number,
  pageWidth: number = A4_WIDTH_MM,
  pageHeight: number = A4_HEIGHT_MM,
  margin: number = PDF_MARGIN_MM,
): FittedImage {
  const maxWidth = Math.max(1, pageWidth - margin * 2);
  const maxHeight = Math.max(1, pageHeight - margin * 2);
  if (pixelWidth <= 0 || pixelHeight <= 0) {
    return { x: margin, y: margin, width: maxWidth, height: maxHeight };
  }
  const aspect = pixelWidth / pixelHeight;
  let width = maxWidth;
  let height = width / aspect;
  if (height > maxHeight) {
    height = maxHeight;
    width = height * aspect;
  }
  const x = margin + (maxWidth - width) / 2;
  const y = margin + (maxHeight - height) / 2;
  return { x, y, width, height };
}

export function ticketPdfFilename(eventTitle?: string, bookingId?: string): string {
  const safeTitle = (eventTitle ?? 'event')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'event';
  const suffix = bookingId ? `-${bookingId.replace(/[^a-zA-Z0-9_-]/g, '')}` : '';
  return `eventhub-tickets-${safeTitle}${suffix}.pdf`;
}

function toElementList(input: HTMLElement | HTMLElement[] | ArrayLike<HTMLElement>): HTMLElement[] {
  if (input instanceof HTMLElement) return [input];
  if (Array.isArray(input)) return input;
  return Array.from(input as ArrayLike<HTMLElement>);
}

/**
 * Export one or more rendered ticket cards to a single PDF, one ticket per A4
 * page. Returns the number of pages written.
 */
export async function downloadTicketsPdf(
  input: HTMLElement | HTMLElement[] | ArrayLike<HTMLElement>,
  filename = 'eventhub-tickets.pdf',
): Promise<number> {
  const elements = toElementList(input).filter(
    (el): el is HTMLElement => el != null && el instanceof HTMLElement,
  );
  if (elements.length === 0) {
    throw new Error('No tickets to export.');
  }

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let pageCount = 0;

  for (const element of elements) {
    const canvas = await html2canvas(element, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
      scrollX: 0,
      scrollY: -window.scrollY,
      windowWidth: Math.max(document.documentElement.scrollWidth, window.innerWidth),
    });
    if (pageCount > 0) pdf.addPage('a4', 'portrait');
    const fit = fitTicketImage(canvas.width, canvas.height);
    const imageData = canvas.toDataURL('image/png');
    pdf.addImage(imageData, 'PNG', fit.x, fit.y, fit.width, fit.height, undefined, 'FAST');
    pageCount++;
  }

  pdf.save(filename);
  return pageCount;
}

/** Export a single ticket element to a PDF download. */
export async function downloadTicketPdf(element: HTMLElement, filename: string): Promise<number> {
  return downloadTicketsPdf([element], filename);
}
