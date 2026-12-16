import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

export function ReadingView({ markdown }: { markdown: string }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <article className="prose dark:prose-invert mx-auto max-w-[800px] px-6 py-8">
        <Markdown remarkPlugins={[remarkGfm]}>{markdown}</Markdown>
      </article>
    </div>
  );
}
