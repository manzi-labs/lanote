import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CodeBlock } from "./CodeBlock";

// Outside the component, so it's the same object every render
const components = { code: CodeBlock };

export function ReadingView({ markdown }: { markdown: string }) {
  return (
    <div className="reading-view min-h-0 flex-1 overflow-y-auto">
      <article
        className="prose mx-auto px-6 py-8 max-md:pb-20" // room for the mobile dock
        // Same font, size and width as the editor, so switching views doesn't reflow the text
        style={{
          fontFamily: "var(--editor-font, inherit)",
          fontSize: "var(--editor-font-size, 16px)",
          maxWidth: "var(--editor-max-width, 800px)",
        }}
      >
        <Markdown remarkPlugins={[remarkGfm]} components={components}>{markdown}</Markdown>
      </article>
    </div>
  );
}
