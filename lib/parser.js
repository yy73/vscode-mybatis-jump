'use strict';

const ATTR_RE = /([A-Za-z_][\w:.-]*)\s*=\s*(["'])([\s\S]*?)\2/g;
const MAPPER_TAG_RE = /<mapper\b([^>]*)>/gi;
const STATEMENT_TAG_RE = /<(select|insert|update|delete|sql)\b([^>]*)>/gi;

function parseAttributes(attrText, offset) {
  const attrs = Object.create(null);
  ATTR_RE.lastIndex = 0;
  let match;
  while ((match = ATTR_RE.exec(attrText)) !== null) {
    const value = match[3];
    const quote = match[2];
    const eq = match[0].indexOf('=');
    const quoteIndex = match[0].indexOf(quote, eq + 1);
    const start = offset + match.index + quoteIndex + 1;
    attrs[match[1]] = {
      value,
      start,
      end: start + value.length,
    };
  }
  return attrs;
}

function parseXmlMapper(text) {
  const mappers = [];
  MAPPER_TAG_RE.lastIndex = 0;
  let mapperMatch;
  while ((mapperMatch = MAPPER_TAG_RE.exec(text)) !== null) {
    const tagStart = mapperMatch.index;
    const attrs = parseAttributes(mapperMatch[1], tagStart + '<mapper'.length);
    const namespace = attrs.namespace ? attrs.namespace.value : '';
    const tagEnd = tagStart + mapperMatch[0].length;
    const closeIndex = text.indexOf('</mapper>', tagEnd);
    const segmentEnd = closeIndex >= 0 ? closeIndex : text.length;
    const segment = text.slice(tagEnd, segmentEnd);
    const statements = [];

    STATEMENT_TAG_RE.lastIndex = 0;
    let statementMatch;
    while ((statementMatch = STATEMENT_TAG_RE.exec(segment)) !== null) {
      const absoluteStart = tagEnd + statementMatch.index;
      const attrOffset = absoluteStart + (1 + statementMatch[1].length);
      const statementAttrs = parseAttributes(statementMatch[2], attrOffset);
      const id = statementAttrs.id;
      if (id) {
        statements.push({
          tag: statementMatch[1].toLowerCase(),
          id: id.value,
          idStart: id.start,
          idEnd: id.end,
          tagStart: absoluteStart,
          tagEnd: absoluteStart + statementMatch[0].length,
        });
      }
    }

    mappers.push({
      namespace,
      tagStart,
      tagEnd,
      statements,
    });
  }
  return mappers;
}

function parseJavaIdentity(text) {
  const packageMatch = /^\s*package\s+([\w.]+)\s*;/m.exec(text);
  const interfaceMatch =
    /\b(?:public\s+|abstract\s+|strictfp\s+)*interface\s+([A-Za-z_$][\w$]*)/m.exec(text);
  if (!interfaceMatch) {
    return null;
  }
  const packageName = packageMatch ? packageMatch[1] : '';
  const interfaceName = interfaceMatch[1];
  return {
    packageName,
    interfaceName,
    fqcn: packageName ? `${packageName}.${interfaceName}` : interfaceName,
    interfaceStart: interfaceMatch.index,
  };
}

function skipQuoted(text, index, quote) {
  let i = index + 1;
  while (i < text.length) {
    if (text[i] === '\\') {
      i += 2;
      continue;
    }
    if (text[i] === quote) {
      return i;
    }
    i++;
  }
  return text.length - 1;
}

function findInterfaceBody(text, interfaceStart) {
  const open = text.indexOf('{', interfaceStart);
  if (open < 0) {
    return null;
  }
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (ch === '/' && text[i + 1] === '/') {
      const nl = text.indexOf('\n', i + 2);
      if (nl < 0) break;
      i = nl;
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      const close = text.indexOf('*/', i + 2);
      if (close < 0) break;
      i = close + 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      i = skipQuoted(text, i, ch);
      continue;
    }
    if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return { start: open + 1, end: i };
      }
    }
  }
  return null;
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findJavaMethodOffset(text, methodName) {
  const identity = parseJavaIdentity(text);
  if (!identity) {
    return null;
  }
  const body = findInterfaceBody(text, identity.interfaceStart);
  if (!body) {
    return null;
  }
  const block = text.slice(body.start, body.end);
  const methodRe = new RegExp(`\\b${escapeRegExp(methodName)}\\s*\\(`, 'g');
  let match;
  while ((match = methodRe.exec(block)) !== null) {
    const absolute = body.start + match.index;
    const lineStart = text.lastIndexOf('\n', absolute - 1) + 1;
    const linePrefix = text.slice(lineStart, absolute);
    if (linePrefix.includes('//') || /^\s*\*/.test(linePrefix)) {
      continue;
    }
    // Only consider declarations, not calls inside a default method body.
    const before = text.slice(Math.max(0, absolute - 40), absolute);
    if (/\.\s*$/.test(before)) {
      continue;
    }
    return absolute;
  }
  return null;
}

function offsetToPosition(text, offset) {
  let line = 0;
  let lastLineStart = 0;
  for (let i = 0; i < offset; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      lastLineStart = i + 1;
    }
  }
  return { line, character: offset - lastLineStart };
}

module.exports = {
  parseAttributes,
  parseXmlMapper,
  parseJavaIdentity,
  findJavaMethodOffset,
  offsetToPosition,
};
