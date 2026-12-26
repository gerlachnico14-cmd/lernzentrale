/**
 * Setzt Zeilen, die nur aus `$$…$$` bestehen, als eigenen Formelblock.
 * remark-math zeichnet `$$…$$` in einer Zeile sonst klein im Fließtext, Brüche werden dann schwer lesbar.
 */
export const formelnAbsetzen = (text: string): string =>
  text.replace(/^\$\$([^\n$]+)\$\$$/gm, (_, formel: string) => `$$\n${formel}\n$$`)
