interface HelpProps {
  isMac: boolean
  onClose: () => void
}

function shortcut(isMac: boolean, key: string): string {
  return `${isMac ? 'Cmd' : 'Ctrl'}+${key}`
}

export function Help({ isMac, onClose }: HelpProps) {
  return (
    <div className="modal" data-testid="help-modal" onClick={onClose}>
      <div className="dialog help-dialog" onClick={(event) => event.stopPropagation()}>
        <header className="help-header">
          <h2>MysticPad Help</h2>
          <button onClick={onClose} aria-label="Close help">
            Close
          </button>
        </header>

        <section>
          <h3>Create and open a linked page</h3>
          <ol>
            <li>Select a word or phrase in the editor.</li>
            <li>
              Press <kbd>{shortcut(isMac, 'L')}</kbd>, click <strong>Link to Page & Open</strong>, or right-click and
              choose <strong>Link to Page & Open</strong>.
            </li>
            <li>If that page already exists, MysticPad opens it. Otherwise it creates the page and jumps into it.</li>
            <li>Use Back and Forward to return.</li>
          </ol>
          <p>
            Wiki links look like <code>[[Page Title]]</code>. Existing titles are auto-linked unless you turn Auto-link
            off.
          </p>
        </section>

        <section>
          <h3>Keyboard shortcuts</h3>
          <table>
            <tbody>
              <tr>
                <td>Link selection and open the page</td>
                <td>
                  <kbd>{shortcut(isMac, 'L')}</kbd>
                </td>
              </tr>
              <tr>
                <td>Quick open / search</td>
                <td>
                  <kbd>{shortcut(isMac, 'K')}</kbd>
                </td>
              </tr>
              <tr>
                <td>New page</td>
                <td>
                  <kbd>{shortcut(isMac, 'N')}</kbd>
                </td>
              </tr>
              <tr>
                <td>Help</td>
                <td>
                  <kbd>F1</kbd> or <kbd>{isMac ? 'Cmd+?' : '?'}</kbd>
                </td>
              </tr>
              <tr>
                <td>Back</td>
                <td>
                  <kbd>Alt+Left</kbd> or <kbd>{shortcut(isMac, '[')}</kbd>
                </td>
              </tr>
              <tr>
                <td>Forward</td>
                <td>
                  <kbd>Alt+Right</kbd> or <kbd>{shortcut(isMac, ']')}</kbd>
                </td>
              </tr>
              <tr>
                <td>Cycle edit / split / preview</td>
                <td>
                  <kbd>{shortcut(isMac, 'E')}</kbd>
                </td>
              </tr>
              <tr>
                <td>Save</td>
                <td>
                  <kbd>{shortcut(isMac, 'S')}</kbd>
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        <section>
          <h3>Folders, scripts, images, and files</h3>
          <p>
            The left sidebar is one tree of pages and stored files. Create nested folders, then add pages or drop files
            into the selected folder. Images preview inline. Text and code files such as <code>.sh</code>,{' '}
            <code>.py</code>, <code>.js</code>, <code>.json</code>, and <code>.txt</code> open in the editor. PDFs and
            other binary files can be opened or downloaded.
          </p>
          <p>
            Images default to <code>attachments/</code>. Scripts and other files default to <code>files/</code>. Link to a
            stored file from any Markdown page, for example <code>[deploy](files/deploy.sh)</code> or{' '}
            <code>![diagram](attachments/diagram.png)</code>.
          </p>
        </section>

        <section>
          <h3>Import from VoodooPad</h3>
          <p>
            Use <strong>Import .vpdoc</strong> for a VoodooPad bundle, zip, folder, or <code>store.vpsqlite</code> file.
            Plain text, Markdown, HTML, RTF, and RTFD pages become Markdown. Embedded pictures are copied into{' '}
            <code>attachments/</code>. After import, MysticPad shows a summary of pages, skipped items, and attachments.
          </p>
        </section>

        <section>
          <h3>Dropbox and Google Drive</h3>
          <ol>
            <li>
              On the desktop app, choose <strong>Open Notebook Folder</strong> and pick a folder inside Dropbox or Google
              Drive.
            </li>
            <li>Each page is a Markdown file. Nested sidebar folders are real subdirectories, so the sync client copies the same tree.</li>
            <li>Repeat on your other computers and open the same folder.</li>
            <li>
              If a sync client writes a conflicted copy, MysticPad leaves it out of the page tree and lists it in the
              conflict banner so you can merge it by hand.
            </li>
          </ol>
          <p>The web preview stores the notebook in this browser. Export Markdown when you want a zip of the folder.</p>
        </section>
      </div>
    </div>
  )
}
