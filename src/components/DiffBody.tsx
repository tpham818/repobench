import type { ReactNode } from 'react';
import type { DiffFile } from '../diff';
import { highlightLine, languageForPath } from '../highlight';

export function DiffBody({
  file,
  fileIndex,
  renderHunkActions,
}: {
  file: DiffFile;
  fileIndex: number;
  renderHunkActions?: (fileIndex: number, hunkIndex: number, file: DiffFile) => ReactNode;
}) {
  if (file.binary) return <div className="diff-note">Binary file — not shown</div>;
  if (file.hunks.length === 0) return <div className="diff-note">No textual changes.</div>;

  const language = languageForPath(file.path);

  return (
    <div className="diff-body">
      {file.hunks.map((hunk, hunkIndex) => {
        const actions = renderHunkActions?.(fileIndex, hunkIndex, file);
        return (
          <div className="diff-hunk" key={hunkIndex}>
            <div className="diff-hunk-head">
              <span className="hunk-range">{hunk.header}</span>
              {actions && <span className="hunk-actions">{actions}</span>}
            </div>
            <div className="diff-hunk-scroll">
              <div className="diff-lines">
                {hunk.lines.map((line, index) => {
                  if (line.type === 'meta') {
                    return (
                      <div className="diff-line meta" key={index}>
                        <span className="code">{line.text}</span>
                      </div>
                    );
                  }
                  const sign = line.type === 'add' ? '+' : line.type === 'del' ? '−' : ' ';
                  return (
                    <div className={`diff-line ${line.type}`} key={index}>
                      <span className="ln old">{line.oldNo ?? ''}</span>
                      <span className="ln new">{line.newNo ?? ''}</span>
                      <span className="sign">{sign}</span>
                      <span
                        className="code"
                        dangerouslySetInnerHTML={{
                          __html: highlightLine(line.text || ' ', language),
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
