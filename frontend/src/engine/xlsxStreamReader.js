// Streaming, memory-efficient XLSX reader for browser Workers and Node.js.
// Uses ZIP Central Directory random access via Blob.slice() + DecompressionStream("deflate-raw")
// so only xl/workbook.xml, xl/_rels/workbook.xml.rels, xl/sharedStrings.xml, and the
// target "Raw Data" worksheet XML are read and streamed chunk-by-chunk without full-file buffering.

import { normalize } from "./closureRules.js";

const EOCD_SIG = 0x06054b50;
const ZIP64_LOCATOR_SIG = 0x07064b50;
const ZIP64_EOCD_SIG = 0x06064b50;
const CD_HEADER_SIG = 0x02014b50;

const utf8Decoder = new TextDecoder("utf-8");

export function decodeXmlEntities(str) {
  if (!str || !str.includes("&")) return str;
  return str.replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, (full, entity) => {
    switch (entity) {
      case "amp":
        return "&";
      case "lt":
        return "<";
      case "gt":
        return ">";
      case "quot":
        return '"';
      case "apos":
        return "'";
      default:
        if (entity.startsWith("#x") || entity.startsWith("#X")) {
          const code = Number.parseInt(entity.slice(2), 16);
          return Number.isFinite(code) ? String.fromCodePoint(code) : full;
        }
        if (entity.startsWith("#")) {
          const code = Number.parseInt(entity.slice(1), 10);
          return Number.isFinite(code) ? String.fromCodePoint(code) : full;
        }
        return full;
    }
  });
}

function getAttr(tagAttrs, name) {
  // Match attribute name preceded by whitespace, supporting both single and double quotes.
  const re = new RegExp(`(?:^|\\s)(?:[a-zA-Z0-9_-]+:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`);
  const match = re.exec(tagAttrs);
  if (!match) return "";
  return decodeXmlEntities(match[1] ?? match[2] ?? "");
}

function getExactAttr(tagAttrs, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`);
  const match = re.exec(tagAttrs);
  if (!match) return "";
  return decodeXmlEntities(match[1] ?? match[2] ?? "");
}

export function colRefToIndex(ref) {
  let col = 0;
  for (let i = 0; i < ref.length; i++) {
    const code = ref.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      col = col * 26 + (code - 64);
    } else if (code >= 97 && code <= 122) {
      col = col * 26 + (code - 96);
    } else {
      break;
    }
  }
  return col - 1;
}

function normalizeZipPath(target) {
  const clean = String(target || "").replace(/\\/g, "/").replace(/^\/+/, "");
  const base = clean.startsWith("xl/") ? clean : `xl/${clean}`;
  const parts = [];
  for (const part of base.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
}

async function readZipEntries(blob) {
  const tailSize = Math.min(blob.size, 65557);
  const tailOffset = blob.size - tailSize;
  const tailBuf = await blob.slice(tailOffset, blob.size).arrayBuffer();
  const tailView = new DataView(tailBuf);

  let eocdPos = -1;
  for (let i = tailBuf.byteLength - 22; i >= 0; i--) {
    if (tailView.getUint32(i, true) === EOCD_SIG) {
      const commentLen = tailView.getUint16(i + 20, true);
      if (i + 22 + commentLen <= tailBuf.byteLength) {
        eocdPos = i;
        break;
      }
    }
  }

  if (eocdPos === -1) {
    throw new Error("Invalid XLSX file: ZIP directory not found.");
  }

  let cdSize = tailView.getUint32(eocdPos + 12, true);
  let cdOffset = tailView.getUint32(eocdPos + 16, true);
  let totalEntries = tailView.getUint16(eocdPos + 10, true);

  if (
    cdSize === 0xffffffff ||
    cdOffset === 0xffffffff ||
    totalEntries === 0xffff
  ) {
    const locPos = eocdPos - 20;
    if (locPos >= 0 && tailView.getUint32(locPos, true) === ZIP64_LOCATOR_SIG) {
      const zip64EocdOffset = Number(tailView.getBigUint64(locPos + 8, true));
      const zip64Buf = await blob
        .slice(zip64EocdOffset, zip64EocdOffset + 56)
        .arrayBuffer();
      const zip64View = new DataView(zip64Buf);
      if (zip64View.getUint32(0, true) === ZIP64_EOCD_SIG) {
        cdSize = Number(zip64View.getBigUint64(40, true));
        cdOffset = Number(zip64View.getBigUint64(48, true));
      }
    }
  }

  const cdBuf = await blob.slice(cdOffset, cdOffset + cdSize).arrayBuffer();
  const cdView = new DataView(cdBuf);
  const cdBytes = new Uint8Array(cdBuf);

  const entries = new Map();
  let p = 0;

  while (p + 46 <= cdBuf.byteLength) {
    if (cdView.getUint32(p, true) !== CD_HEADER_SIG) break;

    const method = cdView.getUint16(p + 10, true);
    let compSize = cdView.getUint32(p + 20, true);
    let uncompSize = cdView.getUint32(p + 24, true);
    const fnLen = cdView.getUint16(p + 28, true);
    const exLen = cdView.getUint16(p + 30, true);
    const cmLen = cdView.getUint16(p + 32, true);
    let localHeaderOffset = cdView.getUint32(p + 42, true);

    const name = utf8Decoder.decode(cdBytes.subarray(p + 46, p + 46 + fnLen));

    if (
      compSize === 0xffffffff ||
      uncompSize === 0xffffffff ||
      localHeaderOffset === 0xffffffff
    ) {
      let exPos = p + 46 + fnLen;
      const exEnd = exPos + exLen;
      while (exPos + 4 <= exEnd) {
        const id = cdView.getUint16(exPos, true);
        const size = cdView.getUint16(exPos + 2, true);
        if (id === 0x0001) {
          let fieldPos = exPos + 4;
          if (uncompSize === 0xffffffff && fieldPos + 8 <= exPos + 4 + size) {
            uncompSize = Number(cdView.getBigUint64(fieldPos, true));
            fieldPos += 8;
          }
          if (compSize === 0xffffffff && fieldPos + 8 <= exPos + 4 + size) {
            compSize = Number(cdView.getBigUint64(fieldPos, true));
            fieldPos += 8;
          }
          if (
            localHeaderOffset === 0xffffffff &&
            fieldPos + 8 <= exPos + 4 + size
          ) {
            localHeaderOffset = Number(cdView.getBigUint64(fieldPos, true));
          }
          break;
        }
        exPos += 4 + size;
      }
    }

    entries.set(name.toLowerCase(), {
      name,
      method,
      compSize,
      uncompSize,
      localHeaderOffset
    });

    p += 46 + fnLen + exLen + cmLen;
  }

  return entries;
}

async function openEntryDecompressedStream(blob, entry) {
  const localBuf = await blob
    .slice(entry.localHeaderOffset, entry.localHeaderOffset + 30)
    .arrayBuffer();
  const localView = new DataView(localBuf);
  const fnLen = localView.getUint16(26, true);
  const exLen = localView.getUint16(28, true);

  const dataStart = entry.localHeaderOffset + 30 + fnLen + exLen;
  const dataSlice = blob.slice(dataStart, dataStart + entry.compSize);

  if (entry.method === 0) {
    return dataSlice.stream();
  }
  if (entry.method === 8) {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("Browser does not support DecompressionStream.");
    }
    return dataSlice
      .stream()
      .pipeThrough(new DecompressionStream("deflate-raw"));
  }

  throw new Error(`Unsupported ZIP compression method: ${entry.method}`);
}

async function readEntryText(blob, entry) {
  const stream = await openEntryDecompressedStream(blob, entry);
  const reader = stream.getReader();
  const decoder = new TextDecoder("utf-8");
  let out = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    out += decoder.decode(value, { stream: true });
  }
  out += decoder.decode();
  return out;
}

function findRawDataSheetInfo(workbookXml, relsXml) {
  const relMap = new Map();
  const relRe = /<Relationship\b([^>]*?)\/?>/gi;
  let relMatch;
  while ((relMatch = relRe.exec(relsXml)) !== null) {
    const attrs = relMatch[1];
    const id = getExactAttr(attrs, "Id");
    const target = getExactAttr(attrs, "Target");
    if (id && target) {
      relMap.set(id, normalizeZipPath(target));
    }
  }

  const sheetRe = /<(?:[a-zA-Z0-9_-]+:)?sheet\b([^>]*?)\/?>/gi;
  let sheetMatch;
  let sheetIndex = 0;

  while ((sheetMatch = sheetRe.exec(workbookXml)) !== null) {
    const attrs = sheetMatch[1];
    const name = getExactAttr(attrs, "name");
    const rid =
      getExactAttr(attrs, "r:id") || getAttr(attrs, "id");
    const currentIndex = sheetIndex++;

    if (normalize(name) === "raw data") {
      const targetPath = relMap.get(rid);
      if (!targetPath) {
        throw new Error(`Worksheet relationship missing for "${name}".`);
      }
      return {
        index: currentIndex,
        name,
        targetPath
      };
    }
  }

  throw new Error("Raw Data sheet not found.");
}

function parseTagName(rawTag) {
  const spaceIdx = rawTag.search(/\s/);
  const rawName = spaceIdx === -1 ? rawTag : rawTag.slice(0, spaceIdx);
  const isClosing = rawName.startsWith("/");
  const withoutSlash = isClosing ? rawName.slice(1) : rawName;
  const colonIdx = withoutSlash.indexOf(":");
  const localName = colonIdx === -1 ? withoutSlash : withoutSlash.slice(colonIdx + 1);
  return {
    name: isClosing ? `/${localName}` : localName,
    attrs: spaceIdx === -1 ? "" : rawTag.slice(spaceIdx)
  };
}

async function streamSharedStrings(blob, entry, onProgress) {
  const strings = [];
  if (!entry) return strings;

  const stream = await openEntryDecompressedStream(blob, entry);
  const reader = stream.getReader();
  const decoder = new TextDecoder("utf-8");

  let carry = "";
  let inSi = false;
  let inRPh = false;
  let inT = false;
  let siText = "";
  let tText = "";
  let totalChars = 0;
  const approxChars = Math.max(1, entry.uncompSize || 1);

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    const chunkText = carry + decoder.decode(value, { stream: true });
    totalChars += value.byteLength;
    carry = "";

    let pos = 0;
    const len = chunkText.length;

    while (pos < len) {
      const lt = chunkText.indexOf("<", pos);
      if (lt === -1) {
        if (inT && !inRPh) tText += chunkText.slice(pos);
        break;
      }

      if (lt > pos && inT && !inRPh) {
        tText += chunkText.slice(pos, lt);
      }

      const gt = chunkText.indexOf(">", lt + 1);
      if (gt === -1) {
        carry = chunkText.slice(lt);
        break;
      }

      const tag = chunkText.slice(lt + 1, gt);
      pos = gt + 1;

      if (tag.startsWith("?") || tag.startsWith("!")) continue;

      const selfClosing = tag.endsWith("/");
      const rawTag = selfClosing ? tag.slice(0, -1).trim() : tag.trim();
      const { name } = parseTagName(rawTag);

      if (name === "si") {
        if (!selfClosing) {
          inSi = true;
          inRPh = false;
          inT = false;
          siText = "";
          tText = "";
        } else {
          strings.push("");
        }
      } else if (name === "/si") {
        if (inSi) {
          strings.push(siText);
          inSi = false;
          inT = false;
          inRPh = false;
          siText = "";
          tText = "";
        }
      } else if (name === "rPh") {
        if (!selfClosing) inRPh = true;
      } else if (name === "/rPh") {
        inRPh = false;
      } else if (name === "t") {
        if (inSi && !inRPh && !selfClosing) {
          inT = true;
          tText = "";
        }
      } else if (name === "/t") {
        if (inT && !inRPh) {
          siText += decodeXmlEntities(tText);
          inT = false;
          tText = "";
        }
      }
    }

    if (onProgress && strings.length % 10000 === 0) {
      const ratio = Math.min(1, totalChars / approxChars);
      onProgress(ratio, strings.length);
    }
  }

  return strings;
}

function formatCellValue(type, rawVal, sharedStrings) {
  if (type === "s") {
    const idx = Number.parseInt(rawVal, 10);
    return Number.isFinite(idx) && idx >= 0 && idx < sharedStrings.length
      ? String(sharedStrings[idx]).trim()
      : "";
  }
  if (type === "inlineStr" || type === "str") {
    return decodeXmlEntities(rawVal).trim();
  }
  if (type === "b") {
    const trimmed = rawVal.trim();
    return trimmed === "1" || trimmed.toLowerCase() === "true"
      ? "true"
      : "false";
  }
  if (type === "e") {
    return decodeXmlEntities(rawVal).trim();
  }
  // Numeric or default
  const trimmed = rawVal.trim();
  if (!trimmed) return "";
  if (trimmed.includes("e") || trimmed.includes("E")) {
    const num = Number(trimmed);
    if (Number.isFinite(num)) return String(num);
  }
  return trimmed;
}

/**
 * Stream the Raw Data sheet from an XLSX Blob/File.
 * Calls `onHeader(headers)` for the first non-empty row, which must return
 * an array/Set of column indices needed for data rows (or null to receive all columns).
 * Then calls `onRow(sparseValues, rowCount)` for every subsequent row.
 */
export async function streamRawDataSheet(
  blob,
  { onProgress, onHeader, onRow }
) {
  onProgress?.({ phase: "Reading workbook index...", percent: 2 });

  const entries = await readZipEntries(blob);

  const workbookEntry = entries.get("xl/workbook.xml");
  const relsEntry = entries.get("xl/_rels/workbook.xml.rels");

  if (!workbookEntry || !relsEntry) {
    throw new Error("Invalid XLSX workbook structure.");
  }

  const [workbookXml, relsXml] = await Promise.all([
    readEntryText(blob, workbookEntry),
    readEntryText(blob, relsEntry)
  ]);

  const sheetInfo = findRawDataSheetInfo(workbookXml, relsXml);
  const sheetEntry = entries.get(sheetInfo.targetPath.toLowerCase());
  if (!sheetEntry) {
    throw new Error(`Worksheet XML not found: ${sheetInfo.targetPath}`);
  }

  const sharedStringsEntry = entries.get("xl/sharedstrings.xml");
  onProgress?.({ phase: "Loading shared strings...", percent: 5 });

  const sharedStrings = await streamSharedStrings(
    blob,
    sharedStringsEntry,
    (ratio) => {
      onProgress?.({
        phase: "Loading shared strings...",
        percent: 5 + Math.round(ratio * 15)
      });
    }
  );

  onProgress?.({ phase: "Streaming Raw Data rows...", percent: 20 });

  const stream = await openEntryDecompressedStream(blob, sheetEntry);
  const reader = stream.getReader();
  const decoder = new TextDecoder("utf-8");

  let carry = "";
  let headerRead = false;
  let neededColMask = null; // Uint8Array(columnCount) for O(1) check
  let columnCount = 0;

  let inSheetData = false;
  let finishedSheetData = false;
  let inRow = false;
  let inCell = false;
  let inV = false;
  let inIs = false;
  let inT = false;
  let inF = false;

  let currentCol = 0;
  let cellCol = 0;
  let cellType = "n";
  let vText = "";
  let isText = "";
  let tText = "";
  let rowValues = [];
  let rowMaxCol = -1;

  let processedRows = 0;
  let bytesDecompressed = 0;
  // Rough estimate: uncompressed XML size (if known and > 0) for smooth progress
  const approxTotalBytes = Math.max(
    1,
    sheetEntry.uncompSize || sheetEntry.compSize * 6 || 1
  );

  while (!finishedSheetData) {
    const { done, value } = await reader.read();
    if (done) break;

    bytesDecompressed += value.byteLength;
    const chunkText = carry + decoder.decode(value, { stream: true });
    carry = "";

    let pos = 0;
    const len = chunkText.length;

    while (pos < len) {
      const lt = chunkText.indexOf("<", pos);
      if (lt === -1) {
        if (inV && !inF) vText += chunkText.slice(pos);
        else if (inT && inIs && !inF) tText += chunkText.slice(pos);
        break;
      }

      if (lt > pos) {
        if (inV && !inF) vText += chunkText.slice(pos, lt);
        else if (inT && inIs && !inF) tText += chunkText.slice(pos, lt);
      }

      const gt = chunkText.indexOf(">", lt + 1);
      if (gt === -1) {
        carry = chunkText.slice(lt);
        break;
      }

      const tag = chunkText.slice(lt + 1, gt);
      pos = gt + 1;

      if (tag.startsWith("?") || tag.startsWith("!")) continue;

      const selfClosing = tag.endsWith("/");
      const rawTag = selfClosing ? tag.slice(0, -1).trim() : tag.trim();
      const { name, attrs } = parseTagName(rawTag);

      if (!inSheetData) {
        if (name === "sheetData" && !selfClosing) {
          inSheetData = true;
        }
        continue;
      }

      if (name === "/sheetData") {
        finishedSheetData = true;
        break;
      }

      if (name === "row") {
        if (!selfClosing) {
          inRow = true;
          currentCol = 0;
          rowValues = headerRead ? new Array(columnCount) : [];
          rowMaxCol = -1;
        }
      } else if (name === "/row") {
        if (inRow) {
          inRow = false;
          if (!headerRead) {
            const headers = Array.from(
              { length: rowMaxCol + 1 },
              (_, i) => rowValues[i] ?? ""
            );
            if (headers.some((h) => h.trim() !== "")) {
              headerRead = true;
              columnCount = headers.length;
              const neededCols = onHeader(headers, sheetInfo);
              if (neededCols && neededCols.length) {
                neededColMask = new Uint8Array(columnCount);
                for (const colIdx of neededCols) {
                  if (colIdx >= 0 && colIdx < columnCount) {
                    neededColMask[colIdx] = 1;
                  }
                }
              }
            }
          } else {
            processedRows++;
            await onRow(rowValues);
            if (processedRows % 5000 === 0) {
              const ratio = Math.min(0.99, bytesDecompressed / approxTotalBytes);
              onProgress?.({
                phase: `Processing Raw Data (${processedRows.toLocaleString("en-IN")} rows)...`,
                percent: 20 + Math.round(ratio * 72),
                processedRows
              });
            }
          }
        }
      } else if (name === "c" && inRow) {
        const rAttr = getExactAttr(attrs, "r");
        if (rAttr) {
          cellCol = colRefToIndex(rAttr);
          currentCol = cellCol + 1;
        } else {
          cellCol = currentCol++;
        }

        if (!selfClosing) {
          // Fast skip if header is read and this column is not needed
          const skipCell =
            headerRead &&
            neededColMask !== null &&
            (cellCol >= neededColMask.length || neededColMask[cellCol] === 0);

          if (!skipCell) {
            inCell = true;
            cellType = getExactAttr(attrs, "t") || "n";
            vText = "";
            isText = "";
            tText = "";
            inV = false;
            inIs = false;
            inT = false;
            inF = false;
          } else {
            inCell = false;
          }
        }
      } else if (name === "/c") {
        if (inCell) {
          const val =
            cellType === "inlineStr"
              ? formatCellValue("inlineStr", isText, sharedStrings)
              : formatCellValue(cellType, vText, sharedStrings);
          if (val !== "") {
            rowValues[cellCol] = val;
            if (cellCol > rowMaxCol) rowMaxCol = cellCol;
          }
          inCell = false;
          inV = false;
          inIs = false;
          inT = false;
          inF = false;
        }
      } else if (inCell) {
        if (name === "f") {
          if (!selfClosing) inF = true;
        } else if (name === "/f") {
          inF = false;
        } else if (name === "v" && !inF) {
          if (!selfClosing) {
            inV = true;
            vText = "";
          }
        } else if (name === "/v") {
          inV = false;
        } else if (name === "is" && !inF) {
          if (!selfClosing) {
            inIs = true;
            isText = "";
          }
        } else if (name === "/is") {
          inIs = false;
        } else if (name === "t" && inIs && !inF) {
          if (!selfClosing) {
            inT = true;
            tText = "";
          }
        } else if (name === "/t" && inIs) {
          if (inT) {
            isText += decodeXmlEntities(tText);
            inT = false;
            tText = "";
          }
        }
      }
    }
  }

  try {
    await reader.cancel();
  } catch {
    // ignore cancel errors
  }

  if (!headerRead) {
    throw new Error("Raw Data sheet is empty or has no header row.");
  }

  return {
    sheetInfo,
    processedRows
  };
}
