namespace RetroCrt {
  const glyphs: Record<string, string> = {
    "0": "0e11131519110e",
    "1": "040c040404040e",
    "2": "0e11010204081f",
    "3": "1e01010e01011e",
    "4": "02060a121f0202",
    "5": "1f10101e01011e",
    "6": "0e10101e11110e",
    "7": "1f010204080808",
    "8": "0e11110e11110e",
    "9": "0e11110f01010e",
    C: "0f10101010100f",
    H: "1111111f111111",
    S: "0f10100e01011e",
    T: "1f040404040404",
    E: "1f10101e10101f",
    R: "1e11111e141211",
    O: "0e11111111110e",
    P: "1e11111e101010",
    A: "0e11111f111111",
    U: "1111111111110e",
    V: "11111111110a04",
    L: "1010101010101f",
    I: "0e04040404040e",
    ":": "00040400040400",
    " ": "00000000000000",
    Y: "11110a04040404",
    M: "111b1515111111",
    N: "11191513111111",
    "/": "01020204080810",
    W: "11111115151b11",
    F: "1f10101e101010",
  };

  // Pixel alphabet for VCR / tuner commands. Only our local glyph paths
  // are inserted into the DOM, never movie titles or text supplied by pages.
  export function readout(text: string): string {
    let d = "",
      x = 0;
    for (const char of text) {
      const glyph = glyphs[char] || glyphs[" "];
      for (let y = 0; y < 7; y++)
        for (let j = 0; j < 5; j++) {
          if (parseInt(glyph.slice(y * 2, y * 2 + 2), 16) & (16 >> j))
            d += "M" + (x + j) + " " + y + "h1v1h-1Z";
        }
      x += 6;
    }
    return '<svg viewBox="0 0 ' + (x - 1) + ' 7" fill="currentColor"><path d="' + d + '"/></svg>';
  }
}
