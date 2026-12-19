/// <reference types="vite/client" />

// Vite's client types declare the non-code modules a bundler can import:
// CSS, images, fonts, `?raw` and `?url` suffixes, and import.meta.env.
//
// From TypeScript 6 on, a side-effect import with no declaration is an error
// (TS2882), so without this reference `import "./index.css"` in main.tsx does
// not compile. TypeScript 5 let it pass silently, which is why the project got
// this far without the file.
