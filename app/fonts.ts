import {
  Baloo_Thambi_2, Chakra_Petch, Cinzel, DM_Sans, Grenze_Gotisch, Hind_Guntur, IM_Fell_English, Literata, Mukta, Mukta_Malar, Noto_Sans_Kannada,
  Noto_Serif_Devanagari, Noto_Serif_Kannada, Noto_Serif_Tamil, Noto_Serif_Telugu, Playfair_Display, Special_Elite,
} from "next/font/google";

// Baloo Thambi and Mukta Malar cover Tamil and English in one design.
const display = Baloo_Thambi_2({ subsets: ["latin", "tamil"], variable: "--font-display", weight: ["600", "700"] });
const ui = Mukta_Malar({ subsets: ["latin", "tamil"], variable: "--font-ui", weight: ["400", "600"] });
const book = Literata({ subsets: ["latin"], variable: "--font-book" });
const bookTamil = Noto_Serif_Tamil({ subsets: ["tamil"], variable: "--font-book-tamil", preload: false });

// Hindi, Telugu and Kannada. Each one downloads only when its letters are on the page.
const hindi = Mukta({ subsets: ["devanagari"], variable: "--font-hindi", weight: ["400", "600"], preload: false });
const telugu = Hind_Guntur({ subsets: ["telugu"], variable: "--font-telugu", weight: ["400", "600"], preload: false });
const kannada = Noto_Sans_Kannada({ subsets: ["kannada"], variable: "--font-kannada", preload: false });
const bookHindi = Noto_Serif_Devanagari({ subsets: ["devanagari"], variable: "--font-book-hindi", preload: false });
const bookTelugu = Noto_Serif_Telugu({ subsets: ["telugu"], variable: "--font-book-telugu", preload: false });
const bookKannada = Noto_Serif_Kannada({ subsets: ["kannada"], variable: "--font-book-kannada", preload: false });

// Genre title faces. These download only when a page uses them.
const scifi = Chakra_Petch({ subsets: ["latin"], weight: "600", variable: "--font-scifi", preload: false });
const fantasy = Cinzel({ subsets: ["latin"], variable: "--font-fantasy", preload: false });
const romance = Playfair_Display({ subsets: ["latin"], style: "italic", variable: "--font-romance", preload: false });
const horror = Grenze_Gotisch({ subsets: ["latin"], variable: "--font-horror", preload: false });
const mystery = Special_Elite({ subsets: ["latin"], weight: "400", variable: "--font-mystery", preload: false });
const history = IM_Fell_English({ subsets: ["latin"], weight: "400", variable: "--font-history", preload: false });

// "A voice you love" in Settings.
const lovedBody = DM_Sans({ subsets: ["latin"], variable: "--font-loved-body", preload: false });
const lovedTitle = Playfair_Display({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-loved-title", preload: false });

export const fontVariables = [display, ui, book, bookTamil, hindi, telugu, kannada, bookHindi, bookTelugu, bookKannada, scifi, fantasy, romance, horror, mystery, history, lovedBody, lovedTitle].map((f) => f.variable).join(" ");
