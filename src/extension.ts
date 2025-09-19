import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';


function replaceStringRange(text: string, startLine: number, endLine: number, newContent: string): string {
  const lines = text.split(/\r?\n/);

  // Replace the range of lines with the new content
  const newLines = [
    ...lines.slice(0, startLine),
    ...newContent.split(/\r?\n/),
    ...lines.slice(endLine)
  ];

  return newLines.join("\n");
}

class DocView{
  path: fs.PathLike
  content: string
  watcher
  view
  constructor(docPath, view){
    this.path = docPath
    this.content = ''
    this.watcher = null
    this.view = view
  }
  setContent(content){
    this.content = content
  }

  subscribe() {
    if (this.watcher) this.unsubscribe();
    const fullPath = getFullPathFromPath(this.path);
    let timeout
    this.watcher = fs.watch(fullPath, () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => this.syncFromReal(), 10);
    });
    setTimeout(() => this.syncFromReal(), 10)
  }

  unsubscribe() {
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
  }

  async syncFromReal() {
    const stringPath = `${this.path}`;
    const fullPath = getFullPathFromPath(this.path);
    if (!fs.existsSync(fullPath)) return;
    const content = fs.readFileSync(fullPath, "utf8");
    const text = this.view.content
    console.log(text)
    const textLines = text.split(/\r?\n/);
    const titleLines = textLines.map(getFileReference);

    const lineNumb = titleLines.findIndex(ref => stringPath === ref);
    if (lineNumb === -1) {
      console.warn(`File ref not found ${this.path}`);
      return;
    }

    const nextTitleIndex = titleLines.findIndex((ref, ind) => ind > lineNumb && !!ref);
    const deleteTo = nextTitleIndex > -1 ? nextTitleIndex : textLines.length;

    if (content === textLines.slice(lineNumb + 1, deleteTo).join("\n")) {
      console.log("skip", this.path);
      return;
    }
    this.view.content = replaceStringRange(this.view.content,lineNumb + 1, deleteTo, content)
    console.log('new content', this.view.content)
    this.view.updateDebuff()
  }
}

class EditorView{
  path: fs.PathLike
  docViews: Map<fs.PathLike, DocView>
  content: string
  viewPath: string
  timeout
  constructor(editorPath){
    this.path = editorPath
    this.docViews = new Map()
    this.content = ''
    this.viewPath = ''
  }

  async loadEditor(editor: vscode.TextEditor){

    console.log("Load editor")


    await this.loadContent(editor)

    const doc = editor.document;
    console.log(doc)
    for (let i = 0; i < doc.lineCount; i++) {
        const line = doc.lineAt(i).text;
        const relPath = getFileReference(line);
        //console.log(relPath||'x', line)
        if (!relPath) continue;
        this.loadTarget(relPath)
      }
  }

  async loadContent(editor: vscode.TextEditor){
    this.viewPath = editor.document.uri.path
    const edit = await vscode.window.showTextDocument(vscode.Uri.file(this.viewPath))
    this.content = edit.document.getText()
  }

  loadTarget(relPath: string){
        console.log("Use real path", relPath)
        if(!this.docViews.has(relPath)){
          this.docViews.set(relPath, new DocView(relPath, this))
        }
        const docView = this.docViews.get(relPath)
        docView?.subscribe()
  }

  async update() {
    const uri = vscode.Uri.file(this.viewPath);

    // open the document (does not show it in UI)
    const document = await vscode.workspace.openTextDocument(uri);

    // build an edit
    const edit = new vscode.WorkspaceEdit();
    const fullRange = new vscode.Range(
      document.positionAt(0),
      document.positionAt(document.getText().length)
    );
    edit.replace(uri, fullRange, this.content);

    // apply edit (affects buffer, not saved until user saves)
    await vscode.workspace.applyEdit(edit);
  }

  updateDebuff(){
      clearTimeout(this.timeout);
      this.timeout = setTimeout(() => this.update(), 30);
  }
}

export function activate(context: vscode.ExtensionContext) {
  
  const views = new Map() as Map<string, EditorView>;

    vscode.workspace.textDocuments.forEach(doc => {
    if (doc.uri.scheme === "file") {
      initDocView(doc);
    }
  });

  // Open existing canvas or create new
  vscode.workspace.onDidOpenTextDocument(doc => {
    if (doc.uri.scheme === "file") {
      initDocView(doc);
    }
  })
  async function initDocView(doc){
    if (doc.languageId !== 'multifile') return;
    console.log("Open MF document")

    const editor = await vscode.window.showTextDocument(doc, { preview: false });

    if (!views.has(doc.uri.fsPath)) {
      views.set(doc.uri.fsPath, new EditorView(doc.uri.fsPath));
    }
    views.get(doc.uri.fsPath)?.loadEditor(editor)
  };

  // Listen for typing new dividers
  vscode.workspace.onDidChangeTextDocument(async (event) => {
    if (event.document.languageId !== 'multifile') return;
    await new Promise(resolve=> setTimeout(resolve, 10))
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document !== event.document) return;
    const text = event.document.getText();
    const textLines = text.split(/\r?\n/).map(line => line+'\n');

    console.log('=== Text change detected ===');
    console.log('Change object:', event.contentChanges);
    const persistantEditor = await vscode.window.showTextDocument(editor.document, { preview: false });

    for (const change of event.contentChanges) {
      const linesToAdd = change.text.split(/\r?\n/).length
      const lines = textLines.slice(change.range.start.line, change.range.start.line + linesToAdd);
      for(let ordS in lines){
        let ord = parseInt(ordS)
        const line = lines[ord]
        const nextLine = lines[ord+1]
        const idx = change.range.start.line + ord;
        console.log(`Processing line ${idx}: "${line}" "${nextLine}"`);

        if(nextLine !== undefined){
          if(!getFileReference(nextLine.slice(0, -1))){
            console.log("skipping content", line)
            continue
          }
        }

        const relPath = getFileReference(line.slice(0, -1))
        if (!relPath) continue;
        const fullPath = path.join(vscode.workspace.rootPath || '', relPath);
        console.log(`  Divider matched: "${relPath}" → full path: "${fullPath}"`);

        if (fs.existsSync(fullPath)) {
          console.log("file found")
          if (!views.has(editor.document.uri.fsPath)) {
            views.set(editor.document.uri.fsPath, new EditorView(editor.document.uri.fsPath));
          }
          let view = views.get(editor.document.uri.fsPath)
          view?.loadContent(persistantEditor)
          view?.loadTarget(relPath)

        } else {
          console.log('  File does not exist, skipping insertion.');
        }
      };
    }
  });

  // Save → sync canvas sections to files
  vscode.workspace.onDidSaveTextDocument(async (doc) => {
    if (doc.languageId !== 'multifile') return;
    await syncToFiles(doc.getText(), views, doc);
  });
}

// Parse canvas text and write sections to files
async function syncToFiles(text: string, views: Map<string, EditorView>, document) {
  const sections = text.split(/---- (.+) ----\n/g).filter(Boolean);

  for (let i = 0; i < sections.length; i += 2) {
    const relPath = sections[i].trim();
    const content = (sections[i + 1] ?? "").replace(/(\r?\n)$/, "");
    
    const fullPath = path.join(vscode.workspace.rootPath || '', relPath);
    let register = false
    if(!fs.existsSync(fullPath)){
      register = true
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    }
    try {
      
      await vscode.workspace.fs.writeFile(
        vscode.Uri.file(fullPath),
        Buffer.from(content, 'utf8')
      );
    } catch (e) {
      console.error('Failed to write file', fullPath, e);
    }
    if(register){
      console.log("new editor file register")
      const persistantEditor = await vscode.window.showTextDocument(document, { preview: false });
      const editorPath = document.uri.fsPath
      if (!views.has(editorPath)) {
        views.set(editorPath, new EditorView(editorPath));
      }
      let view = views.get(editorPath)
      view?.loadContent(persistantEditor)
      view?.loadTarget(relPath)
    }
  }
}

function getFileReference(line: string): string {
  const match = line.match(/^---- (.+) ----$/);
  return match ? match[1].trim() : "";
}

function getFullPath(line){
  const relPath = getFileReference(line)
  if(!relPath) return ''
  return path.join(vscode.workspace.rootPath || '', relPath);
}

function getFullPathFromPath(relPath){
  return path.join(vscode.workspace.rootPath || '', relPath);
}

export function deactivate() {}