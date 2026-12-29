# Ready books

Ten public-domain books that every reader can open with one tap. There is at least one for each look.

| File | Text | First published | Source |
|---|---|---|---|
| `thirukkural.json` | Thiruvalluvar: 10 of 133 chapters, in Tamil. English verse by G. U. Pope, meanings by W. H. Drew and John Lazarus | English edition 1886 | [Project Madurai](https://www.projectmadurai.org/) 1 and 153, prepared by K. Kalyanasundaram |
| `sherlock-holmes.json` | Arthur Conan Doyle: "A Scandal in Bohemia", "The Red-Headed League", "The Blue Carbuncle" | 1892 | [Project Gutenberg 1661](https://www.gutenberg.org/ebooks/1661) |
| `the-happy-prince.json` | Oscar Wilde: all five tales | 1888 | [Project Gutenberg 902](https://www.gutenberg.org/ebooks/902) |
| `as-a-man-thinketh.json` | James Allen: the whole book | 1903 | [Project Gutenberg 4507](https://www.gutenberg.org/ebooks/4507) |
| `alice-in-wonderland.json` | Lewis Carroll: the whole book | 1865 | [Project Gutenberg 11](https://www.gutenberg.org/ebooks/11) |
| `the-time-machine.json` | H. G. Wells: the first 5 of 16 chapters | 1895 | [Project Gutenberg 35](https://www.gutenberg.org/ebooks/35) |
| `the-monkeys-paw.json` | W. W. Jacobs: the whole story | 1902 | [Project Gutenberg 12122](https://www.gutenberg.org/ebooks/12122) |
| `gift-of-the-magi.json` | O. Henry: "The Gift of the Magi" and "A Service of Love" | 1906 | [Project Gutenberg 2776](https://www.gutenberg.org/ebooks/2776) |
| `my-reminiscences.json` | Rabindranath Tagore: his first 8 chapters, about childhood. Translated by Surendranath Tagore | English edition 1917 | [Project Gutenberg 22217](https://www.gutenberg.org/ebooks/22217) |
| `history-of-a-candle.json` | Michael Faraday: the first 2 of 6 lectures, edited by William Crookes | 1861 | [Project Gutenberg 14474](https://www.gutenberg.org/ebooks/14474) |

Indian copyright ends 60 years after the year an author or translator dies. The last to die was H. G. Wells, in 1946, so all ten are free to use.

## Changes to the texts

- Picture notes, page headers and licence pages were removed.
- The Tamil couplets follow the copy in `@crrajaguru/thirukkural` on npm (MIT), compared with Project Madurai, which has more typing mistakes. We corrected couplets 98, 154, 298, 412, 599 and 784 by hand. **A Tamil reader should check these six.**
- A few misprints in the English meanings were corrected.
- Tagore: the translator's footnotes were left out. The name of the first chapter is ours, since the book gives it none.
- Faraday: the drawings, their numbers and the footnotes were left out. The editor's notes on what Faraday did are in round brackets.
- Alice: the lines Carroll added to one poem in later editions were left out. The Mouse's tale is set as an ordinary verse.
- *The Monkey's Paw* and Faraday's lectures had only numbers, so the chapter names are ours.

## Loading them

```sh
node supabase/ready-books/sql.mjs | psql "$DATABASE_URL"
```

It is safe to run again. Readers keep their place.

A quiz, word list, chapter notes or podcast with no reader (`owner_id` or `user_id` is null) is shared with everyone. Only someone with access to the database can share one.
