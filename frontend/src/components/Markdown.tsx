import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

type Props = { children?: string; className?: string };

export default function Markdown({ children = '', className }: Props) {
  return (
    // space-y-* guarantees vertical gaps between block nodes (p, ul, ol, etc.)
    <div className={`space-y-3 ${className || ''}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          // add bottom margin to paragraphs; remove it on the last one
          p: (props) => <p className="leading-relaxed mb-3 last:mb-0" {...props} />,
          strong: (props) => <strong className="font-bold" {...props} />,
          em: (props) => <em className="italic" {...props} />,
          ul: (props) => <ul className="list-disc ml-5 mb-3 last:mb-0" {...props} />,
          ol: (props) => <ol className="list-decimal ml-5 mb-3 last:mb-0" {...props} />,
          a: (props) => <a {...props} className="underline" target="_blank" rel="noreferrer" />,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}