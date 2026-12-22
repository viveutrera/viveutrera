import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useId, useState } from 'react';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';
import { normalizeBlogLink, sanitizeBlogContent } from '../../lib/blogContent';

interface BlogEditorProps {
  initialContent: string;
  disabled: boolean;
  onChange: (content: string) => void;
}

export function BlogEditor({ initialContent, disabled, onChange }: BlogEditorProps) {
  const titleId = useId();
  const urlId = useId();
  const [linkValue, setLinkValue] = useState<string>();
  const [linkError, setLinkError] = useState('');
  const editor = useEditor({
    content: sanitizeBlogContent(initialContent),
    extensions: [StarterKit.configure({
      blockquote: false,
      bulletList: false,
      code: false,
      codeBlock: false,
      heading: false,
      horizontalRule: false,
      listItem: false,
      orderedList: false,
      strike: false,
      underline: false,
      link: {
        openOnClick: false,
        autolink: false,
        linkOnPaste: false,
        isAllowedUri: (url) => Boolean(normalizeBlogLink(url)),
        HTMLAttributes: { target: null, rel: null, class: null }
      }
    })],
    editorProps: { attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-labelledby': titleId } },
    onUpdate: ({ editor: current }) => onChange(current.getHTML())
  });
  const commands = useEditorState({
    editor,
    selector: ({ editor: current }) => current ? {
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      link: current.isActive('link'),
      undo: current.can().undo(),
      redo: current.can().redo()
    } : null
  });

  useEffect(() => { editor?.setEditable(!disabled, false); }, [editor, disabled]);

  if (!editor || !commands) return null;

  function editLink() {
    setLinkError('');
    setLinkValue(String(editor?.getAttributes('link').href ?? ''));
  }

  function applyLink() {
    const href = normalizeBlogLink(linkValue ?? '');
    if (!href || !editor) {
      setLinkError('Escribe una dirección completa que empiece por https:// o http://.');
      return;
    }
    const chain = editor.chain().focus();
    if (editor.state.selection.empty && !editor.isActive('link')) {
      chain.insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run();
    } else {
      chain.extendMarkRange('link').setLink({ href }).run();
    }
    setLinkValue(undefined);
  }

  return (
    <div className="blog-editor">
      <strong id={titleId}>Contenido</strong>
      <div className="blog-editor-tools" role="group" aria-label="Formato del contenido">
        <Button type="button" variant="ghost" aria-pressed={commands.bold} disabled={disabled} onClick={() => editor.chain().focus().toggleBold().run()}>Negrita</Button>
        <Button type="button" variant="ghost" aria-pressed={commands.italic} disabled={disabled} onClick={() => editor.chain().focus().toggleItalic().run()}>Cursiva</Button>
        <Button type="button" variant="ghost" disabled={disabled} onClick={editLink}>{commands.link ? 'Editar enlace' : 'Insertar enlace'}</Button>
        {commands.link ? (
          <Button type="button" variant="ghost" disabled={disabled} onClick={() => {
            editor.chain().focus().extendMarkRange('link').unsetLink().run();
            setLinkValue(undefined);
          }}>Quitar enlace</Button>
        ) : null}
        <Button type="button" variant="ghost" disabled={disabled || !commands.undo} onClick={() => editor.chain().focus().undo().run()}>Deshacer</Button>
        <Button type="button" variant="ghost" disabled={disabled || !commands.redo} onClick={() => editor.chain().focus().redo().run()}>Rehacer</Button>
      </div>
      {linkValue !== undefined ? (
        <div className="blog-editor-link">
          <FormField id={urlId} label="Dirección del enlace" type="url" inputMode="url" value={linkValue} error={linkError} disabled={disabled}
            onChange={(event) => setLinkValue(event.target.value)} onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                applyLink();
              }
            }} />
          <div className="blog-editor-tools">
            <Button type="button" variant="secondary" disabled={disabled} onClick={applyLink}>Aplicar enlace</Button>
            <Button type="button" variant="ghost" disabled={disabled} onClick={() => {
              setLinkValue(undefined);
              editor.commands.focus();
            }}>Cancelar</Button>
          </div>
        </div>
      ) : null}
      <EditorContent editor={editor} className="blog-editor-content" />
    </div>
  );
}
