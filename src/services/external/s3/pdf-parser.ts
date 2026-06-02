import axios from 'axios';
import { PDFParse } from 'pdf-parse';
import logger from '../../../config/logger.js';
import { AppError } from '../../../utils/AppError.js';

/**
 * Fetch PDF from S3 URL and extract text content
 * @param s3Url - The S3 URL of the PDF file
 * @returns Extracted text content from the PDF
 * @throws AppError if URL is invalid, file cannot be fetched, or parsing fails
 */
export async function parseTextFromS3PDF(s3Url: string): Promise<string> {
  try {
    // Validate URL
    if (!s3Url || typeof s3Url !== 'string') {
      throw new AppError('Invalid S3 URL provided', 400);
    }

    // Validate URL format
    try {
      new URL(s3Url);
    } catch (error) {
      throw new AppError('Invalid URL format', 400);
    }

    logger.info(`Fetching PDF from S3 URL: ${s3Url}`);

    // Fetch PDF file from S3
    const response = await axios.get(s3Url, {
      responseType: 'arraybuffer',
      timeout: 30000, // 30 seconds timeout
      headers: {
        Accept: 'application/pdf',
      },
    });

    if (!response.data) {
      throw new AppError('Failed to fetch PDF file from S3', 500);
    }

    // Convert arraybuffer to buffer
    const pdfBuffer = Buffer.from(response.data);

    // Validate that we received a PDF
    if (pdfBuffer.length === 0) {
      throw new AppError('Empty PDF file received', 400);
    }

    // Check PDF magic bytes (PDF files start with %PDF)
    const pdfHeader = pdfBuffer.toString('ascii', 0, 4);
    if (pdfHeader !== '%PDF') {
      throw new AppError('File is not a valid PDF', 400);
    }

    logger.info(`PDF fetched successfully. Size: ${pdfBuffer.length} bytes`);

    // Convert Buffer to Uint8Array for PDFParse compatibility
    const uint8Array = new Uint8Array(pdfBuffer);

    // Parse PDF and extract text
    const parser = new PDFParse(uint8Array);
    await parser; // Wait for PDF to load
    const textResult = await parser.getText();

    if (!textResult || !textResult.text) {
      throw new AppError('Failed to extract text from PDF', 500);
    }

    const extractedText = textResult.text.trim();

    logger.info(
      `PDF parsed successfully. Extracted ${extractedText.length} characters of text`
    );

    // Clean up parser resources
    await parser.destroy();

    return extractedText;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    if (axios.isAxiosError(error)) {
      if (error.code === 'ECONNABORTED') {
        throw new AppError('Request timeout while fetching PDF from S3', 408);
      }
      if (error.response) {
        throw new AppError(
          `Failed to fetch PDF from S3: ${error.response.status} ${error.response.statusText}`,
          error.response.status
        );
      }
      if (error.request) {
        throw new AppError('Network error while fetching PDF from S3', 503);
      }
    }

    logger.error(`Error in parseTextFromS3PDF: ${error}`);
    throw new AppError(
      `Failed to parse PDF: ${error instanceof Error ? error.message : 'Unknown error'}`,
      500
    );
  }
}

/**
 * Fetch PDF from S3 URL and extract text content with metadata
 * @param s3Url - The S3 URL of the PDF file
 * @returns Object containing extracted text and PDF metadata
 * @throws AppError if URL is invalid, file cannot be fetched, or parsing fails
 */
export async function parsePDFWithMetadata(s3Url: string): Promise<{
  text: string;
  metadata: {
    pages: number;
    info: any;
    numPages: number;
  };
}> {
  try {
    // Validate URL
    if (!s3Url || typeof s3Url !== 'string') {
      throw new AppError('Invalid S3 URL provided', 400);
    }

    // Validate URL format
    try {
      new URL(s3Url);
    } catch (error) {
      throw new AppError('Invalid URL format', 400);
    }

    logger.info(`Fetching PDF from S3 URL: ${s3Url}`);

    // Fetch PDF file from S3
    const response = await axios.get(s3Url, {
      responseType: 'arraybuffer',
      timeout: 30000, // 30 seconds timeout
      headers: {
        Accept: 'application/pdf',
      },
    });

    if (!response.data) {
      throw new AppError('Failed to fetch PDF file from S3', 500);
    }

    // Convert arraybuffer to buffer
    const pdfBuffer = Buffer.from(response.data);

    // Validate that we received a PDF
    if (pdfBuffer.length === 0) {
      throw new AppError('Empty PDF file received', 400);
    }

    // Check PDF magic bytes
    const pdfHeader = pdfBuffer.toString('ascii', 0, 4);
    if (pdfHeader !== '%PDF') {
      throw new AppError('File is not a valid PDF', 400);
    }

    logger.info(`PDF fetched successfully. Size: ${pdfBuffer.length} bytes`);

    // Parse PDF and extract text with metadata
    const parser = new PDFParse(pdfBuffer);
    await parser; // Wait for PDF to load
    const textResult = await parser.getText();
    const infoResult = await parser.getInfo();

    if (!textResult) {
      throw new AppError('Failed to parse PDF', 500);
    }

    const extractedText = textResult.text ? textResult.text.trim() : '';
    const numPages = textResult.pages?.length || 0;

    logger.info(
      `PDF parsed successfully. Extracted ${extractedText.length} characters from ${numPages} pages`
    );

    // Clean up parser resources
    await parser.destroy();

    return {
      text: extractedText,
      metadata: {
        pages: numPages,
        info: infoResult || {},
        numPages: numPages,
      },
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    if (axios.isAxiosError(error)) {
      if (error.code === 'ECONNABORTED') {
        throw new AppError('Request timeout while fetching PDF from S3', 408);
      }
      if (error.response) {
        throw new AppError(
          `Failed to fetch PDF from S3: ${error.response.status} ${error.response.statusText}`,
          error.response.status
        );
      }
      if (error.request) {
        throw new AppError('Network error while fetching PDF from S3', 503);
      }
    }

    logger.error(`Error in parsePDFWithMetadata: ${error}`);
    throw new AppError(
      `Failed to parse PDF: ${error instanceof Error ? error.message : 'Unknown error'}`,
      500
    );
  }
}
