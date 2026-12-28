/**
 * Cleans Markdown formatting and inline page citations before passing text to
 * text-to-speech so spoken output sounds natural on both client and server.
 */
export function cleanTextForSpeech(text: string): string {
  // Strip ATX Markdown heading markers (# .. ######) only at the start of lines,
  // preserving legitimate # characters inside code or normal text.
  return text
    .replace(/\[(?:Pages?|pages?)\s*\d+(?:\s*[-–]\s*\d+)?\]/g, " ")
    .replace(/^ {0,3}#{1,6}[ \t]+(.+?)[ \t]*#*$/gm, "$1.")
    .replace(/^ {0,3}[-*+][ \t]+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\r?\n+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\.\./g, ".")
    .trim();
}
