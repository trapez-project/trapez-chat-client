# Formatting Messages

Trapez supports Markdown formatting in all messages and threads. Use the toolbar buttons or type the syntax directly — both work.

---

## Toolbar

The formatting toolbar appears above the message input. Click any button to apply formatting to selected text, or place your cursor and click to insert a placeholder.

| Button | What it does |
|--------|--------------|
| **B** | Bold |
| *I* | Italic |
| ~~S~~ | Strikethrough |
| `</>` | Inline code |
| `{}` | Code block |
| ❝ | Blockquote |
| •— | Bulleted list |
| 1. | Numbered list |

**Keyboard shortcuts:** `Ctrl+B` for bold, `Ctrl+I` for italic.

---

## Text Emphasis

| Syntax | Result |
|--------|--------|
| `**bold**` or `__bold__` | **bold** |
| `*italic*` or `_italic_` | *italic* |
| `~~strikethrough~~` | ~~strikethrough~~ |

---

## Headings

```
# Heading 1
## Heading 2
### Heading 3
#### Heading 4
```

---

## Lists

**Unordered:**
```
- First item
- Second item
  - Nested item
```

**Ordered:**
```
1. First item
2. Second item
3. Third item
```

**Task list:**
```
- [ ] Unchecked item
- [x] Checked item
- [ ] Another open item
```

Renders as a list with interactive-looking checkboxes. Checked items use `[x]` (lowercase x).

---

## Links

```
[Link text](https://example.com)
[Link with title](https://example.com "Hover title")
```

Plain `https://` URLs are also detected automatically, and so is an address that starts
with `www.` (`www.example.com`), which opens over `https://`. A bare domain such as
`example.com` stays text, as on GitHub: too much ordinary writing looks like one
(`node.js`, `bericht.pdf`). The message box offers a preview for both kinds before the
message goes (see [Adding a preview to a message](admin-configuration.md#adding-a-preview-to-a-message)).
Under each one is a button that fetches a link preview card with title, description, and thumbnail, or the card itself when the link's domain is on a list; see [Every link asks first](admin-configuration.md#every-link-asks-first).

---

## Code

**Inline code** — wrap with backticks:

```
Use `git status` to check the working tree.
```

**Fenced code block** — wrap with triple backticks. Add a language name for syntax highlighting:

````
```python
def greet(name):
    return f"Hello, {name}!"
```
````

Supported languages include Python, JavaScript, TypeScript, Go, Rust, Java, C, C++, SQL, YAML, JSON, Bash, Dockerfile, and [many more](https://highlightjs.org/download/).

**Indented code block** — indent with 4 spaces:

```
    function hello() {
        console.log("hi")
    }
```

---

## Blockquotes

```
> This is a quoted line.
> It can span multiple lines.
```

---

## Tables

```
| Column A | Column B | Column C |
|----------|----------|----------|
| Cell 1   | Cell 2   | Cell 3   |
| Cell 4   | Cell 5   | Cell 6   |
```

---

## Horizontal Rule

Three or more hyphens on their own line:

```
---
```

---

## Emoji

Use emoji shortcodes surrounded by colons:

| Shortcode | Emoji |
|-----------|-------|
| `:smile:` | 😄 |
| `:+1:` | 👍 |
| `:heart:` | ❤️ |
| `:rocket:` | 🚀 |
| `:tada:` | 🎉 |
| `:sheep:` | 🐑 |
| `:warning:` | ⚠️ |
| `:check:` | ✔️ |

The full list of supported shortcodes can be found at [emoji-cheat-sheet.com](https://www.webfx.com/tools/emoji-cheat-sheet/).

---

## File Attachments

Click the **paperclip icon** (📎) next to the input to attach a file.

| File type | Behaviour |
|-----------|-----------|
| Image (JPG, PNG, GIF, WebP, …) | Displayed inline in the chat |
| Video (MP4, WebM, …) | Inline video player |
| Audio (MP3, OGG, WAV, …) | Inline audio player |
| PDF | Download button; opens in a browser tab on click |
| Any other file | Download card with file name and size |

All files are stored securely on the server and require authentication to access.

---

## Commands

Type `/` at the start of the message box and the commands are offered. Typing more
letters narrows the list. The arrow keys move through it, **Tab** or **Enter** fills
the command in, and **Escape** closes the list. A command already typed out in full,
like `/shrug` or `/call`, is sent with a single **Enter**.

| Command | What it does |
|---|---|
| `/me waves` | Says it as something you do: everyone sees *Alice waves*. It is a Matrix `m.emote`, so Element and other Matrix apps show it the same way, and Trapez shows theirs. In a thread it goes into the thread |
| `/shrug` or `/shrug no idea` | Sends the message with ¯\\\_(ツ)\_/¯ at the end |
| `/topic Release on Friday` | Changes the channel's topic, the line under its name. Only somebody the channel allows can change it, and anybody else is told so |
| `/invite anna` | Opens the invitation with the name already filled in. It does not invite by itself: in an encrypted channel the invitation is what hands over the keys to earlier messages, and the invitation dialog is where you choose whether it does ([what a newcomer may read](encryption.md#what-a-newcomer-may-read)) |
| `/join general` | Joins a channel by its address and opens it. A name on its own means a channel on your own server (`#general:your-server`); a full address like `#ops:partner.example` works across servers |
| `/dm anna` | Opens your direct conversation with Anna, or starts one, as *New direct message* in the sidebar does. A name on its own means somebody on your own server; `@anna:partner.example` works across servers |
| `/poll` or `/poll Lunch where?` | Opens the dialog for a poll, with the question filled in if one was typed. The answers go in there, one to a field ([polls](message-actions.md#polls)) |
| `/call` | Starts the call in the conversation you are in, or joins the one that is running there. Nothing goes after it: `/call me later` is not sent and starts nothing, and the line under the box says to begin it with `//` to send it as a message. In the call there already, it says so instead of joining again; in a call somewhere else, Trapez asks before leaving it |

When a command cannot do what it was asked, a line under the box says why, and what you
typed stays in the box so you can fix it. A name the box does not know is not sent as a
message by mistake; it says there is no such command instead.

In your [note to self](message-actions.md#note-to-self), `/invite`, `/call` and `/poll` are
not offered: there is nobody else there.

To send a message that starts with a slash, type two: `//me` sends `/me`. Text where the
slash is not followed by a single word, like `/etc/hosts`, is sent as it is.

---

## Tips

- Press **Enter** to send, **Shift+Enter** to add a new line inside the message.
- Select text before clicking a toolbar button to wrap the selection. Click without a selection to insert a placeholder you can type over.
- You can combine formatting: `**_bold italic_**`, `` **`bold code`** ``, etc.
