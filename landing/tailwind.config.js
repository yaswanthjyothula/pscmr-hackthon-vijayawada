/** Colours come only from the brand palette (src/styles/tokens.ts mirrors these). */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    colors: {
      transparent: "transparent", current: "currentColor",
      ink: "#030A09", orange: "#E95010", navy: "#232F5D", cream: "#FEEECA", grey: "#C4C6CA", white: "#FFFFFF",
      "orange-dark": "#C7430D", "navy-tint": "#E6E8F0", "sky-top": "#F7F3EA", "deep-ink": "#0B1110",
    },
    fontFamily: {
      display: ['"Clash Display"', '"Inter Variable"', "system-ui", "sans-serif"],
      sans: ['"Inter Variable"', "system-ui", "sans-serif"],
    },
    extend: {},
  },
  plugins: [],
};
