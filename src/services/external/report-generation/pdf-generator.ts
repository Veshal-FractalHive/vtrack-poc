import puppeteer from 'puppeteer';

/**
 * Generate footer template with page numbers
 * Returns HTML for a purple banner footer with page numbers in format "current / total"
 * Uses Puppeteer's built-in pageNumber and totalPages classes
 */
export const getFooterTemplate = (): string => {
  return `
    <div style="
      width: 100%;
      height: 100%;
      background-color: #7959f7;
      padding: 8px 20px;
      display: flex;
      justify-content: flex-end;
      align-items: center;
      font-family: Helvetica, Arial, sans-serif;
      font-size: 12px;
      font-weight: normal;
      color: #ffffff;
      box-sizing: border-box;
    ">
      <span class="pageNumber"></span> / <span class="totalPages"></span>
    </div>
  `;
};

export interface PDFOptions {
  format?: 'A4' | 'Letter';
  margin?: {
    top?: string;
    right?: string;
    bottom?: string;
    left?: string;
  };
  printBackground?: boolean;
  displayHeaderFooter?: boolean;
  headerTemplate?: string;
  footerTemplate?: string;
}

// Common Puppeteer args for server environments (EC2/Ubuntu)
const getPuppeteerArgs = () => {
  return [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-accelerated-2d-canvas',
    '--no-first-run',
    '--no-zygote',
    // '--single-process',
    '--disable-gpu',
  ];
};

/**
 * Generate PDF from HTML content using Puppeteer
 * @param htmlContent - The HTML content to convert to PDF
 * @param options - PDF generation options
 * @returns PDF buffer
 */
export const generatePDFFromHTML = async (
  htmlContent: string,
  options: PDFOptions = {}
): Promise<Buffer> => {
  const browser = await puppeteer.launch({
    headless: true,
    args: getPuppeteerArgs(),
  });

  try {
    const page = await browser.newPage();

    // Set content - using 'load' instead of 'networkidle0' for better compatibility
    await page.setContent(htmlContent, {
      waitUntil: 'load',
    });

    // Wait a bit for any dynamic content to render
    await new Promise(resolve => setTimeout(resolve, 500));

    // Generate PDF with A4 format
    const pdfBuffer = await page.pdf({
      format: options.format || 'A4',
      margin: options.margin || {
        top: '0',
        right: '0',
        bottom: '30px', // Add bottom margin for footer
        left: '0',
      },
      printBackground: options.printBackground !== false,
      displayHeaderFooter:
        options.displayHeaderFooter !== undefined
          ? options.displayHeaderFooter
          : true,
      headerTemplate: options.headerTemplate || '',
      footerTemplate: options.footerTemplate || getFooterTemplate(),
    });

    return Buffer.from(pdfBuffer);
  } finally {
    await browser.close();
  }
};

/**
 * Generate PDF from URL using Puppeteer
 * @param url - The URL to convert to PDF
 * @param options - PDF generation options
 * @returns PDF buffer
 */
export const generatePDFFromURL = async (
  url: string,
  options: PDFOptions = {}
): Promise<Buffer> => {
  const browser = await puppeteer.launch({
    headless: true,
    args: getPuppeteerArgs(),
  });

  try {
    const page = await browser.newPage();

    // Navigate to URL - using 'load' instead of 'networkidle0' for better compatibility
    await page.goto(url, {
      waitUntil: 'load',
    });

    // Wait a bit for any dynamic content to render
    await new Promise(resolve => setTimeout(resolve, 500));

    // Generate PDF with A4 format
    const pdfBuffer = await page.pdf({
      format: options.format || 'A4',
      margin: options.margin || {
        top: '0',
        right: '0',
        bottom: '30px', // Add bottom margin for footer
        left: '0',
      },
      printBackground: options.printBackground !== false,
      displayHeaderFooter:
        options.displayHeaderFooter !== undefined
          ? options.displayHeaderFooter
          : true,
      headerTemplate: options.headerTemplate || '',
      footerTemplate: options.footerTemplate || getFooterTemplate(),
    });

    return Buffer.from(pdfBuffer);
  } finally {
    await browser.close();
  }
};
