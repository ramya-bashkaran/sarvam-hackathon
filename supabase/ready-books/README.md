# Ready books

Four public-domain books that every reader can open with one tap.

| File | Text | First published | Source |
|---|---|---|---|
| `thirukkural.json` | Thiruvalluvar: 10 of 133 chapters, in Tamil. English verse by G. U. Pope, meanings by W. H. Drew and John Lazarus | English edition 1886 | [Project Madurai](https://www.projectmadurai.org/) 1 and 153, prepared by K. Kalyanasundaram |
| `sherlock-holmes.json` | Arthur Conan Doyle: "A Scandal in Bohemia", "The Red-Headed League", "The Blue Carbuncle" | 1892 | [Project Gutenberg 1661](https://www.gutenberg.org/ebooks/1661) |
| `the-happy-prince.json` | Oscar Wilde: all five tales | 1888 | [Project Gutenberg 902](https://www.gutenberg.org/ebooks/902) |
| `as-a-man-thinketh.json` | James Allen: the whole book | 1903 | [Project Gutenberg 4507](https://www.gutenberg.org/ebooks/4507) |

## Changes to the texts

- Picture notes, page headers and licence pages were removed.
- The Tamil couplets follow the copy in `@crrajaguru/thirukkural` on npm (MIT), compared with Project Madurai, which has more typing mistakes. We corrected couplets 98, 154, 298, 412, 599 and 784 by hand. **A Tamil reader should check these six.**
- A few misprints in the English meanings were corrected.

## Loading them

```sh
node supabase/ready-books/sql.mjs | psql "$DATABASE_URL"
```

It is safe to run again. Readers keep their place.

A quiz, word list, chapter notes or podcast with no reader (`owner_id` or `user_id` is null) is shared with everyone. Only someone with access to the database can share one.
