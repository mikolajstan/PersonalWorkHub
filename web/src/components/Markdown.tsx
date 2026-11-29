import { Typography } from "@mantine/core";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Shows Markdown text (notes, guidelines) as formatted text. remark-gfm adds GitHub's
 * extras: tables, task lists (- [ ] item), strikethrough and plain links.
 */
export function Markdown({ children }: { children: string }) {
  return (
    <Typography fz="sm">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          // Links open in a new tab, so the app stays where it was.
          a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
          // Notes and guidelines sit inside cards and panels, so their headings are drawn
          // smaller than the page's own: "# Heading" looks like a card title, not a page title.
          h1: "h4",
          h2: "h5",
          h3: "h6",
          h4: "h6",
          h5: "h6",
        }}
      >
        {children}
      </ReactMarkdown>
    </Typography>
  );
}
