# Word lists

`ladder-words.json` holds four-letter English words from [wordlist-english](https://www.npmjs.com/package/wordlist-english) 1.2.1 (MIT), which comes from [SCOWL](http://wordlist.aspell.net/).
`common` is sizes 10 to 20 and picks the puzzles. `all` is sizes 10 to 50 and decides which steps count.
Rude and distressing words were taken out. `builder-words.json` holds words of three to seven letters for Word Builder, with the same words taken out. `common` is sizes 10 to 35 and picks the letters. `rest` is sizes 40 and 50, and also counts. Only the server reads it.
The four-letter list is in the database, in `private.ladder_words`, so a finished ladder is checked there too.

SCOWL is copyright 2000-2016 by Kevin Atkinson. Permission to use, copy, modify, distribute and sell these word lists, the associated scripts, the output created from the scripts, and its documentation for any purpose is hereby granted without fee, provided that the above copyright notice appears in all copies and that both that copyright notice and this permission notice appear in supporting documentation. Kevin Atkinson makes no representations about the suitability of this array for any purpose. It is provided "as is" without express or implied warranty.
