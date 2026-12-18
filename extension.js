'use strict';

const vscode = require('vscode');
const { TextDecoder } = require('util');
const {
  parseXmlMapper,
  parseJavaIdentity,
  findJavaMethodOffset,
  offsetToPosition,
} = require('./lib/parser');

const EXCLUDE_GLOB = '**/{node_modules,build,out,target,.git,.gradle,.idea}/**';
const XML_FILE_GLOB = '**/*.xml';

/** @type {Map<string, {uri: import('vscode').Uri, text: string, mappers: ReturnType<typeof parseXmlMapper>}>} */
const xmlIndex = new Map();
let xmlIndexPromise = null;
let xmlIndexReady = false;

function makeXmlInfo(uri, text) {
  return { uri, text, mappers: parseXmlMapper(text) };
}

function rangeFromOffsets(text, start, end) {
  const a = offsetToPosition(text, start);
  const b = offsetToPosition(text, end);
  return new vscode.Range(a.line, a.character, b.line, b.character);
}

async function buildXmlIndex() {
  const uris = await vscode.workspace.findFiles(XML_FILE_GLOB, EXCLUDE_GLOB);
  const decoder = new TextDecoder('utf-8');
  const entries = await Promise.all(
    uris.map(async (uri) => {
      try {
        const bytes = await vscode.workspace.fs.readFile(uri);
        return [uri.fsPath, makeXmlInfo(uri, decoder.decode(bytes))];
      } catch {
        return null;
      }
    }),
  );
  xmlIndex.clear();
  for (const entry of entries) {
    if (entry) {
      xmlIndex.set(entry[0], entry[1]);
    }
  }
  xmlIndexReady = true;
}

function ensureXmlIndex() {
  if (!xmlIndexPromise) {
    xmlIndexPromise = buildXmlIndex().catch((error) => {
      xmlIndexPromise = null;
      xmlIndexReady = false;
      throw error;
    });
  }
  return xmlIndexPromise;
}

function invalidateXmlIndex() {
  xmlIndexPromise = null;
  xmlIndexReady = false;
}

async function javaToXml(document, position) {
  const wordRange = document.getWordRangeAtPosition(position, /[A-Za-z_$][\w$]*/);
  if (!wordRange) {
    return [];
  }
  const methodName = document.getText(wordRange);
  const identity = parseJavaIdentity(document.getText());
  if (!identity || !identity.fqcn) {
    return [];
  }

  await ensureXmlIndex();
  const results = [];
  for (const info of xmlIndex.values()) {
    for (const mapper of info.mappers) {
      if (mapper.namespace !== identity.fqcn) {
        continue;
      }
      for (const statement of mapper.statements) {
        if (statement.id === methodName) {
          results.push(
            new vscode.Location(
              info.uri,
              rangeFromOffsets(info.text, statement.idStart, statement.idEnd),
            ),
          );
        }
      }
    }
  }
  return results;
}

async function xmlToJava(document, position) {
  const text = document.getText();
  const offset = document.offsetAt(position);
  const mappers = parseXmlMapper(text);

  let target = null;
  let namespace = '';
  for (const mapper of mappers) {
    for (const statement of mapper.statements) {
      if (offset >= statement.idStart && offset <= statement.idEnd) {
        target = statement;
        namespace = mapper.namespace;
        break;
      }
    }
    if (target) {
      break;
    }
  }
  if (!target || !namespace) {
    return [];
  }

  const relativeJavaPath = `${namespace.replace(/\./g, '/')}.java`;
  const uris = await vscode.workspace.findFiles(`**/${relativeJavaPath}`, EXCLUDE_GLOB);
  const results = [];
  for (const uri of uris) {
    try {
      const javaDocument = await vscode.workspace.openTextDocument(uri);
      const javaText = javaDocument.getText();
      const methodOffset = findJavaMethodOffset(javaText, target.id);
      if (methodOffset !== null) {
        results.push(
          new vscode.Location(
            uri,
            rangeFromOffsets(javaText, methodOffset, methodOffset + target.id.length),
          ),
        );
      }
    } catch {
      // Ignore unreadable files and keep looking for another candidate.
    }
  }
  return results;
}

function activate(context) {
  context.subscriptions.push(
    vscode.languages.registerDefinitionProvider({ language: 'java' }, {
      provideDefinition: javaToXml,
    }),
  );
  context.subscriptions.push(
    vscode.languages.registerDefinitionProvider({ language: 'xml' }, {
      provideDefinition: xmlToJava,
    }),
  );

  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument((document) => {
      if (document.uri.fsPath.toLowerCase().endsWith('.xml')) {
        if (xmlIndexReady) {
          xmlIndex.set(document.uri.fsPath, makeXmlInfo(document.uri, document.getText()));
        } else {
          invalidateXmlIndex();
        }
      }
    }),
  );

  context.subscriptions.push(
    vscode.workspace.onDidCreateFiles((event) => {
      if (event.files.some((uri) => uri.fsPath.toLowerCase().endsWith('.xml'))) {
        invalidateXmlIndex();
      }
    }),
  );

  context.subscriptions.push(
    vscode.workspace.onDidDeleteFiles((event) => {
      let changed = false;
      for (const uri of event.files) {
        if (xmlIndex.delete(uri.fsPath)) {
          changed = true;
        }
      }
      if (changed) {
        invalidateXmlIndex();
      }
    }),
  );

  context.subscriptions.push(
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      invalidateXmlIndex();
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('mybatisJump.refreshIndex', async () => {
      invalidateXmlIndex();
      try {
        await ensureXmlIndex();
        await vscode.window.showInformationMessage(
          `MyBatis Jump: indexed ${xmlIndex.size} XML files`,
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await vscode.window.showErrorMessage(`MyBatis Jump: ${message}`);
      }
    }),
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
