'use client';

// Applies the saved theme to <html> before first paint (no light flash in dark mode).
// type switches to text/plain on the client so React doesn't warn about rendering a script;
// the browser already ran it while parsing the server HTML.
const html = `try{if(localStorage.getItem('nihongo_theme')==='dark')document.documentElement.setAttribute('data-theme','dark')}catch(e){}`;

export default function ThemeScript() {
  return (
    <script
      type={typeof window === 'undefined' ? 'text/javascript' : 'text/plain'}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
