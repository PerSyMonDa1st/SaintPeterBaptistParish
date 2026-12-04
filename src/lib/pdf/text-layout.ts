import type { PDFDocument, PDFFont, PDFPage, RGB } from "pdf-lib";

const WIN_ANSI_HIGH_CODEPOINTS = new Set<number>([
  0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152,
  0x017d, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a,
  0x0153, 0x017e, 0x0178,
]);

const SYMBOL_REPLACEMENTS: Record<string, string> = {
  "\u20B1": "PHP ",
  "\u2192": "->",
  "\u2190": "<-",
  "\u2194": "<->",
  "\u2264": "<=",
  "\u2265": ">=",
  "\u2260": "!=",
  "\u00D7": "x",
  "\u00F7": "/",
  "\u2212": "-",
};

function isWinAnsiCodePoint(cp: number): boolean {
  return (cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa1 && cp <= 0xff) || WIN_ANSI_HIGH_CODEPOINTS.has(cp);
}

function isWinAnsiChar(ch: string): boolean {
  if (ch.length === 0) return false;
  const cp = ch.codePointAt(0);
  if (cp === undefined || ch.length !== (cp > 0xffff ? 2 : 1)) return false;
  return isWinAnsiCodePoint(cp);
}

/**
 * Normalizes arbitrary UTF-16 strings into characters encodable by pdf-lib StandardFonts (WinAnsi / CP1252).
 * Preserves composed Latin-1 accents (ñ/Ñ/á/é/í/ó/ú), maps PHP peso & common symbols cleanly,
 * strips zero-width characters, and degrades unsupported glyphs (CJK, emoji) to "?".
 */
export function sanitizeWinAnsi(
  input: string | null | undefined,
  opts?: { preserveNewlines?: boolean }
): string {
  if (input == null) return "";

  const preserveNewlines = Boolean(opts?.preserveNewlines);
  let pre = input
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u00A0\t]/g, " ");

  for (const [symbol, replacement] of Object.entries(SYMBOL_REPLACEMENTS)) {
    if (pre.includes(symbol)) {
      pre = pre.split(symbol).join(replacement);
    }
  }

  const normalized = pre.normalize("NFC");
  let out = "";

  for (const ch of normalized) {
    if (ch === "\n") {
      out += preserveNewlines ? "\n" : " ";
      continue;
    }
    const cp = ch.codePointAt(0) ?? 0;
    if (cp < 0x20 || cp === 0x7f) {
      continue;
    }
    if (isWinAnsiCodePoint(cp)) {
      out += ch;
      continue;
    }
    const folded = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (folded.length > 0 && Array.from(folded).every(isWinAnsiChar)) {
      out += folded;
    } else {
      out += "?";
    }
  }

  return out;
}

/**
 * Sanitizes text to WinAnsi and wraps it to fit strictly within `maxWidth` points using `font`.
 * Long unbroken tokens (e.g., verification URLs) are broken cleanly by character.
 */
export function wrapTextLines(
  text: string | null | undefined,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const sanitized = sanitizeWinAnsi(text, { preserveNewlines: true });
  if (maxWidth <= 0) {
    return [sanitized.replace(/\n/g, " ")];
  }

  const paragraphs = sanitized.split("\n");
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const trimmed = paragraph.trim();
    if (!trimmed) {
      lines.push("");
      continue;
    }

    const words = trimmed.split(/\s+/);
    let current = "";

    const pushHardBrokenWord = (word: string) => {
      let chunk = "";
      for (const ch of word) {
        const candidate = `${chunk}${ch}`;
        if (chunk.length > 0 && font.widthOfTextAtSize(candidate, fontSize) > maxWidth) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk = candidate;
        }
      }
      current = chunk;
    };

    for (const word of words) {
      if (!current) {
        if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
          current = word;
        } else {
          pushHardBrokenWord(word);
        }
        continue;
      }

      const candidate = `${current} ${word}`;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
          current = word;
        } else {
          pushHardBrokenWord(word);
        }
      }
    }

    if (current) {
      lines.push(current);
    }
  }

  return lines.length > 0 ? lines : [""];
}

export interface PdfCursorOptions {
  pageWidth: number;
  pageHeight: number;
  topY: number;
  bottomY: number;
  onNewPage?: (page: PDFPage, pageNumber: number) => number;
}

export interface PdfCursor {
  get page(): PDFPage;
  get y(): number;
  set y(nextY: number);
  get pageNumber(): number;
  newPage: () => PDFPage;
  ensureSpace: (requiredHeight: number) => void;
  drawWrapped: (
    text: string | null | undefined,
    opts: {
      x: number;
      maxWidth: number;
      font: PDFFont;
      size: number;
      lineHeight?: number;
      color?: RGB;
    }
  ) => string[];
}

export function createPdfCursor(pdfDoc: PDFDocument, options: PdfCursorOptions): PdfCursor {
  let currentPage = pdfDoc.addPage([options.pageWidth, options.pageHeight]);
  let currentY = options.topY;
  let currentPageNumber = 1;

  const newPage = (): PDFPage => {
    currentPage = pdfDoc.addPage([options.pageWidth, options.pageHeight]);
    currentPageNumber += 1;
    currentY = options.onNewPage ? options.onNewPage(currentPage, currentPageNumber) : options.topY;
    return currentPage;
  };

  const ensureSpace = (requiredHeight: number): void => {
    if (currentY - requiredHeight < options.bottomY) {
      newPage();
    }
  };

  const drawWrapped: PdfCursor["drawWrapped"] = (text, opts) => {
    const lineHeight = opts.lineHeight ?? Math.ceil(opts.size * 1.35);
    const wrapped = wrapTextLines(text, opts.font, opts.size, opts.maxWidth);
    for (const line of wrapped) {
      ensureSpace(lineHeight);
      if (line.length > 0) {
        currentPage.drawText(line, {
          x: opts.x,
          y: currentY,
          size: opts.size,
          font: opts.font,
          ...(opts.color ? { color: opts.color } : {}),
        });
      }
      currentY -= lineHeight;
    }
    return wrapped;
  };

  return {
    get page() {
      return currentPage;
    },
    get y() {
      return currentY;
    },
    set y(nextY: number) {
      currentY = nextY;
    },
    get pageNumber() {
      return currentPageNumber;
    },
    newPage,
    ensureSpace,
    drawWrapped,
  };
}
