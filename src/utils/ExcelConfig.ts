import ExcelJS from 'exceljs';
import type { Response } from 'express';

/* ---------------- TYPES ---------------- */

export type ExcelColumn<T> = {
  header: string;
  key: keyof T;
};

export type ExcelMetric = {
  label: string;
  value: string | number;
};

export type ExcelBuildConfig<T> = {
  fileName?: string;

  title?: {
    text: string;
    mergeAcross: number;
  };

  metrics?: {
    columns: ExcelColumn<ExcelMetric>[];
    rows: ExcelMetric[];
  };

  table: {
    columns: ExcelColumn<T>[];
    rows: T[];
  };

  additionalTables?: {
    title?: string;
    columns: ExcelColumn<Record<string, string | number>>[];
    rows: Record<string, string | number>[];
  }[];
};

/* ---------------- BUILDER ---------------- */

export const buildExcelBuffer = async <
  T extends Record<string, string | number>,
>({
  fileName = 'export.xlsx',
  title,
  metrics,
  table,
  additionalTables = [],
}: ExcelBuildConfig<T>): Promise<{ buffer: Buffer; fileName: string }> => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Sheet 1');

  let currentRow = 1;

  /* ---------------- TITLE ---------------- */
  if (title) {
    worksheet.mergeCells(currentRow, 1, currentRow, title.mergeAcross);

    const titleCell = worksheet.getCell(currentRow, 1);
    titleCell.value = title.text;
    titleCell.font = {
      size: 16,
      bold: true,
      color: { argb: 'FF7959F7' },
      name: 'Times New Roman',
    };
    titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
    titleCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF3F5F7' },
    };

    currentRow += 2;
  }

  /* ---------------- METRICS TABLE ---------------- */
  if (metrics) {
    const metricsHeaderRow = worksheet.getRow(currentRow);
    metrics.columns.forEach((col, index) => {
      const cell = metricsHeaderRow.getCell(index + 1);
      cell.value = col.header;
      cell.font = { bold: true, name: 'Times New Roman' };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFEDE9FF' },
      };
    });

    currentRow++;

    metrics.rows.forEach(row => {
      const rowObj = worksheet.getRow(currentRow);
      metrics.columns.forEach((col, index) => {
        const cell = rowObj.getCell(index + 1);
        cell.value = row[col.key];
        cell.font = { name: 'Times New Roman' };
      });
      currentRow++;
    });

    currentRow += 2;
  }

  const writeTableSection = (
    columns: ExcelColumn<Record<string, string | number>>[],
    rows: Record<string, string | number>[],
    sectionTitle?: string
  ) => {
    if (sectionTitle) {
      const sectionCell = worksheet.getCell(currentRow, 1);
      sectionCell.value = sectionTitle;
      sectionCell.font = { bold: true, size: 12, name: 'Times New Roman' };
      currentRow++;
    }

    const headerRow = worksheet.getRow(currentRow);
    columns.forEach((col, index) => {
      const cell = headerRow.getCell(index + 1);
      cell.value = col.header;
      cell.font = {
        bold: true,
        color: { argb: 'FFFFFFFF' },
        name: 'Times New Roman',
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF7959F7' },
      };
      cell.alignment = {
        horizontal: 'center',
        vertical: 'middle',
        wrapText: true,
      };
    });

    currentRow++;

    rows.forEach(row => {
      const rowObj = worksheet.getRow(currentRow);
      columns.forEach((col, index) => {
        const cell = rowObj.getCell(index + 1);
        cell.value = row[col.key];
        cell.font = { name: 'Times New Roman' };
      });
      currentRow++;
    });

    currentRow += 2;
  };

  /* ---------------- MAIN TABLE ---------------- */
  writeTableSection(
    table.columns as ExcelColumn<Record<string, string | number>>[],
    table.rows as Record<string, string | number>[]
  );

  for (const extraTable of additionalTables) {
    writeTableSection(extraTable.columns, extraTable.rows, extraTable.title);
  }

  /* ---------------- AUTO FIT ---------------- */
  const maxCols = Math.max(
    metrics?.columns.length || 0,
    table.columns.length,
    ...additionalTables.map(t => t.columns.length)
  );
  for (let col = 1; col <= maxCols; col++) {
    let maxLength = 10;
    for (let row = 1; row <= currentRow; row++) {
      const cell = worksheet.getCell(row, col);
      if (cell.value) {
        maxLength = Math.max(maxLength, String(cell.value).length);
      }
    }
    worksheet.getColumn(col).width = Math.min(maxLength + 2, 50);
  }

  worksheet.views = [{ state: 'frozen', ySplit: title ? 1 : 0 }];

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  const buffer = Buffer.from(arrayBuffer as ArrayBuffer);
  return { buffer, fileName };
};

export const sendExcelDownload = (
  res: Response,
  fileName: string,
  buffer: Buffer
) => {
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.status(200).send(buffer);
};
