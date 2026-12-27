-- Word games. The database keeps the answers, checks each result, and gives back lives.

-- Words worth learning from a chapter. A set with no owner is shared, and only the team can make one.
create table public.chapter_words (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid default auth.uid() references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  chapter_position integer not null check (chapter_position between 0 and 599),
  -- The language of the meanings and clues.
  language text not null check (language in ('en', 'ta')),
  words jsonb not null check (jsonb_typeof(words) = 'array' and jsonb_array_length(words) between 4 and 12 and octet_length(words::text) <= 12000),
  created_at timestamptz not null default now(),
  unique nulls not distinct (owner_id, book_id, chapter_position, language)
);
create index chapter_words_book_idx on public.chapter_words (book_id, chapter_position);

create table public.games (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('match', 'guess', 'ladder', 'number', 'equation', 'builder')),
  book_id uuid references public.books (id) on delete set null,
  chapter_position integer check (chapter_position between 0 and 599),
  language text check (language in ('en', 'ta')),
  puzzle jsonb not null check (jsonb_typeof(puzzle) = 'object' and octet_length(puzzle::text) <= 12000),
  progress jsonb not null default '{}',
  won boolean,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index games_reader_idx on public.games (user_id, created_at desc);
create index games_book_id_idx on public.games (book_id);

create table private.game_keys (
  game_id uuid primary key references public.games (id) on delete cascade,
  key jsonb not null check (octet_length(key::text) <= 40000)
);
create table private.ladder_words (word text primary key);
insert into private.ladder_words select unnest(string_to_array('abed abet able ably abut aced aces ache achy acid acme acne acre acts adds adze aeon afar agar aged ages agog ague ahem ahoy aide aids ails aims airs airy ajar akin alas albs ales alga ally alms aloe also alto alum amen amid ammo amok amps anew ankh anon ante anti ants aped apes apex apps apse aqua arch arcs area ares aria arid arks arms army arts arty ashy asks asps atom atop auks aunt aura auto aver avid avow away awed awes awls awry axed axes axis axle axon ayes baas babe baby back bade bags bail bait bake bald bale balk ball balm band bane bang bani bank bans barb bard bare barf bark barn bars base bash bask bass bast bate bath bats baud bawl bays bead beak beam bean bear beat beau beck beds beef been beep beer bees beet begs bell belt bend bent berg berm best beta bets bevy bias bibs bide bids bier bike bile bilk bill bind bins bird bite bits blab blah bled blew blip blob bloc blog blot blow blue blur boar boas boat bobs bode body bogs boil bola bold bole boll bolt bomb bond bone bony book boom boon boor boos boot bops bore born bosh boss both bout bowl bows boys bozo brad brag bran brat bray bred brew brig brim brow buck buds buff bugs bulb bulk bull bump bums bung bunk buns bunt buoy burg burn burp burr burs bury bush buss bust busy buts butt buys buzz byes byte cabs cads cage cake calf calk call calm came camp cams cane cans cant cape caps card care carp cars cart case cash cask cast cats cave caws cede cell cent chap char chat chef chew chic chin chip chit chop chow chug chum cite city clad clam clan clap claw clay clef clew clip clit clod clog clop clot cloy club clue coal coat coax cobs coda code cods coed cogs coif coil coin coke cola cold cols colt coma comb come cone conk cons cook cool coop coos coot cope cops copy cord core cork corm corn cost cosy cote cots coup cove cowl cows cozy crab crag cram craw crew crib crop crow crud crux cube cubs cuds cued cues cuff cull cult cups curb curd cure curl curs curt cusp cuss cute cuts cyst czar dabs dado dads daft dais dale dame damp dams dank dare dark darn dart dash data date daub dawn days daze deaf deal dean dear debs debt deck deed deem deep deer deft defy deli dell demo dens dent deny desk dewy dial dice died diet digs dill dime dims dine ding dins dint dips dire dirk dirt disc dish disk diva dive dock docs dodo doer does doff dogs dole doll dolt dome done dons doom door dope dork dorm dory dose dote doth dots dour dove down doze drab drag dram draw dray drew drip drop drub drum drys dual dubs duck duct dude duds duel dues duet duff duke dull duly dumb dump dune dung dunk duns duos dupe dusk dust duty dyed dyer dyes each earl earn ears ease east easy eats eave ebbs echo ecru eddy edge edgy edit eels eggs egos eked ekes elks ells elms else emir emit emos emus ends envy eons epic eras ergo ergs errs espy etch euro even ever eves evil ewer ewes exam exec exes exit expo eyed eyes face fact fade fads fail fain fair fake fall fame fang fans fare farm fast fate fats faun fawn faze fear feat feds feed feel fees feet fell felt fend fens fern fest feta feud fiat fibs fief fife figs file fill film find fine fink fins fire firm firs fish fist fits five fizz flab flag flak flan flap flat flaw flax flay flea fled flee flew flex flip flit floe flog flop flow flub flue flux foal foam fobs foes fogs fogy foil fold folk fond font food fool foot fops ford fore fork form fort foul four fowl foxy frat fray free fret frog from fuel full fume fund funk furl furs fury fuse fuss futz fuzz gabs gads gaff gags gain gait gala gale gall gals game gamy gang gape gaps garb gash gasp gate gave gawk gaze gear geed geek gees geld gels gems gene gent germ gets gibe gift gigs gild gill gilt gins gird girl girt gist give glad glee glen glib glob glop glow glue glum glut gnat gnaw gnus goad goal goat gobs gods goes gold golf gone gong good goof goon goop gore gory gosh gout gown grab grad gram gray grew grey grid grim grin grip grit grog grow grub guff gulf gull gulp gums gunk guns guru gush gust guts guys gybe gyms gyps gyro hack haft hags hail hair hake hale half hall halo halt hams hand hang hank hard hare hark harm harp hart hasp hate hath hats haul have hawk haws hays haze hazy head heal heap hear heat heck heed heel heft heir held helm help hemp hems hens herb herd here hero hers hews hick hide hied hies high hike hill hilt hims hind hint hips hire hiss hits hive hoax hobo hobs hock hods hoed hoes hogs hold hole holy home hone honk hood hoof hook hoop hoot hope hops horn hose host hour hove howl hows hubs hued hues huff huge hugs hula hulk hull hump hums hung hunk hunt hurl hurt hush husk huts hymn hype hypo iamb ibex ibis iced ices icky icon idea ides idle idly idol iffy ilks ills imam imps inch info inks inky inns into ions iota iris irks iron isle isms itch item jabs jack jade jags jail jamb jams jape jars jaws jays jazz jeep jeer jeez jell jerk jest jets jibe jibs jigs jilt jinn jinx jive jobs jock jogs john join joke jolt josh jots jowl joys judo jugs jump junk jury just jute juts kale keel keen keep kegs kelp kens kept kerb keys khan kick kids kiln kilo kilt kind king kink kiss kite kith kits kiwi knee knew knit knob knot know kook labs lace lack lacy lade lads lady lags laid lain lair lake lama lamb lame lamp lams land lane lank laps lard lark lash lass last late lath lats laud lava lawn laws lays laze lazy lead leaf leak lean leap leas leek leer lees left legs leis lend lens lent less lest lets levy lewd liar lice lick lids lied lief lien lies lieu life lift like lilt lily limb lime limn limo limp limy line link lint lion lips lira lire lisp list lite live load loaf loam loan lobe lobs loci lock loco lode loft loge logo logs loin loll lone long look loom loon loop loot lope lops lord lore lorn lose loss lost lots loud lout love lows luau lube luck lugs lull lump lung lure lurk lush lust lute lynx lyre mace made mads maid mail maim main make male mall malt mama mane mans many maps mare mark mars mart mash mask mass mast mate math mats matt maul maws mayo maze mead meal mean meat meek meet megs meld melt meme memo mend menu meow mere mesa mesh mess mete mewl mews mica mice mien miff mike mild mile milk mill mils mime mind mine mini mink mint minx mire miss mist mite mitt mkay moan moat mobs mock mode mods mold mole moll molt moms monk mono mood moon moor moos moot mope mops more morn moss most mote moth move mows much muck muff mugs mule mull mums murk muse mush musk muss must mute mutt myna myth nabs nags nail name nape naps narc nark nary nave navy nays near neat neck need neon nerd nest nets news newt next nibs nice nick nigh nine nips nits node nods noel noes none nook noon nope norm nose nosh nosy note noun nous nova nubs nuke null numb nuns nuts oafs oaks oars oath oats obey obit oboe odds odes odor offs ogle ogre ohms oils oily oink okay okra oleo omen omit once ones only onto onus onyx oops ooze opal open opts opus oral orbs orcs ores ouch ours oust outs oval oven over ovum owed owes owls owns oxen pace pack pact pads page paid pail pain pair pale pall palm pals pane pang pans pant papa paps pare park pars part pass past pate path pats pave pawl pawn paws pays peak peal pear peas peat peck pecs peed peek peel peep peer pees pegs pelt pens pent peon peps perk perm pert peso pest pets pews pica pick pied pier pies pigs pike pile pill pine ping pink pins pint pipe pips pita pith pits pity plan play plea plod plop plot plow ploy plug plum plus pock pods poem poet poke poky pole poll polo pols pomp pond pone pony pooh pool poor pope pops pore pork port pose posh post posy pots pour pout pram pray prep prey prig prim prod prof prom prop pros prow psst pubs puck puff pugs puke pull pulp puma pump punk puns punt puny pupa pups pure purl purr push puss puts putt pwns pyre quad quay quid quip quit quiz race rack racy raft raga rage rags raid rail rain rake ramp rams rang rank rant raps rapt rare rash rasp rate rats rave rays raze razz read real ream reap rear redo reds reed reef reek reel refs rein rely rend rent reps rest revs rhea ribs rice rich rick ride rids rife riff rift rigs rile rill rime rims rind ring rink riot ripe rips rise risk rite road roam roan roar robe robs rock rode rods roes roil role roll romp rood roof rook room root rope rose rosy rote rots rout rove rows rube rubs ruby rude rued rues ruff rugs ruin rule rump rums rune rung runs runt ruse rush rusk rust ruts sack sacs safe saga sage sago sags said sail sake saki sale salt same sand sane sang sank sans saps sari sash sass sate save saws says scab scad scam scan scar scat scow scud scum seal seam sear seas seat secs sect seed seek seem seen seep seer sees self sell semi send sent sere serf sets sewn sews shad shag shah sham shed shes shim shin ship shod shoe shoo shop shot show shun shut sick sics side sift sigh sign silk sill silo silt sims sine sing sink sins sips sire sirs site sits size skew skid skim skin skip skis skit slab slag slam slap slat slaw slay sled slew slid slim slip slit slob sloe slog slop slot slow slue slug slum slur smog smug snag snap snip snit snob snot snow snub snug soak soap soar sobs sock soda sods sofa soft soil sold sole solo sols some song sons soon soot sops sore sort sots soul soup sour sown sows spam span spar spas spat spay spec sped spew spin spit spot spry spud spun spur stab stag star stay stem step stew stir stop stow stub stud stun subs such suds sued sues suet suit sulk sumo sump sums sung sunk suns sups sure surf swab swag swam swan swap swat sway swig swim swum sync tabs tack taco tact tads tags tail take talc tale talk tall tame tamp tams tang tank tans tape taps tare taro tarp tars tart task tats taut taxi teak teal team tear teas teat teed teem teen tees tell temp tend tens tent term tern test text than that thaw thee them then they thin this thou thru thud thug thus tick tics tide tidy tied tier ties tiff tile till tilt time tine ting tins tint tiny tips tire toad toed toes tofu toga togs toil toke told toll tomb tome toms tone tong tons tony took tool toot tops tore torn tors tort toss tote tots tour tout town tows toys tram trap tray tree trek trig trim trio trip trod trot troy true tsar tuba tube tubs tuck tuft tugs tuna tune tuns turf turn tush tusk tutu twee twig twin twit twos tyke type typo tyre tyro ugly ulna umps undo unit unto upon urea urge uric urns used user uses vain vale vamp vane vans vape vary vase vast vats veal veep veer veil vein veld vend vent verb very vest veto vets vial vibe vice vied vies view vile vine viol visa vise viva void vole volt vote vows wack wade wadi wads waft wage wags waif wail wait wake wale walk wall wand wane want ward ware warm warn warp wars wart wary wash wasp watt wave wavy waxy ways weak weal wean wear webs weds weed week weep weer wees weft weir weld well welt wend wens went wept were west wets wham what when whet whew whey whim whip whir whit whiz whoa whom whys wick wide wife wigs wiki wild wile will wilt wily wimp wind wine wing wink wino wins wipe wire wiry wise wish wisp wist with wits wive woes woke woks wolf womb wont wood woof wool woos word wore work worm worn wove wows wrap wren writ wuss yaks yams yank yaps yard yarn yawl yawn yaws yeah year yeas yell yelp yens yeps yest yeti yews yips yoga yogi yoke yolk yore your yous yowl yuck yuks yule yups zany zaps zeal zebu zeds zero zest zeta zinc zing zips zits zone zoom zoos', ' '));

alter table public.chapter_words enable row level security;
alter table public.games enable row level security;
alter table private.game_keys enable row level security;
alter table private.ladder_words enable row level security;

create policy "Readers see their own and shared words" on public.chapter_words
  for select to authenticated using (owner_id = (select auth.uid()) or owner_id is null);
create policy "Readers save words for chapters they have reached" on public.chapter_words
  for insert to authenticated with check (owner_id = (select auth.uid()) and exists (
    select 1 from public.library_entries e where e.user_id = (select auth.uid()) and e.book_id = chapter_words.book_id and chapter_words.chapter_position <= e.furthest_chapter
  ));
create policy "Readers see their own games" on public.games for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.chapter_words, public.games from anon, authenticated;
grant select on public.chapter_words, public.games to authenticated;
grant insert (book_id, chapter_position, language, words) on public.chapter_words to authenticated;

-- Starts a game the server has prepared. Forty a day is plenty, and stops the table filling up.
create function private.create_game(what text, puzzle jsonb, key jsonb, book uuid, chapter integer, lang text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  made uuid;
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if book is not null and not exists (
    select 1 from public.library_entries e where e.user_id = reader and e.book_id = book and chapter <= e.furthest_chapter
  ) then
    raise exception 'chapter_not_found' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtext('readora_games_' || reader));
  if (select count(*) from public.games g where g.user_id = reader and g.created_at >= private.today()::timestamp at time zone 'Asia/Kolkata') >= 40 then
    return null;
  end if;
  insert into public.games (user_id, kind, puzzle, book_id, chapter_position, language) values (reader, what, puzzle, book, chapter, lang) returning id into made;
  if key is not null then insert into private.game_keys values (made, key); end if;
  return made;
end;
$$;

-- Ends a game. A win gives back one life, up to three a day, and 15 XP for the first four wins of the day.
create function private.end_game(game uuid, reader uuid, victory boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today public.reader_days;
  earned integer := 0;
  healed boolean := false;
begin
  update public.games g set won = victory, finished_at = now() where g.id = game;
  insert into public.reader_days (user_id, day) values (reader, private.today()) on conflict do nothing;
  select * into today from public.reader_days d where d.user_id = reader and d.day = private.today() for update;
  if victory then
    if (select count(*) from public.xp_events e where e.user_id = reader and e.kind = 'game' and e.day = private.today()) < 4 then
      earned := private.award(reader, 'game', game::text, 15, false);
    end if;
    healed := today.lives < 5 and today.lives_won < 3;
    if healed then
      update public.reader_days d set lives = d.lives + 1, lives_won = d.lives_won + 1 where d.user_id = reader and d.day = private.today();
    end if;
  end if;
  return jsonb_build_object('won', victory, 'xp', earned, 'life', healed, 'lives', today.lives + case when healed then 1 else 0 end);
end;
$$;

-- The reader's own open game, held until the move is done.
create function private.open_game(game uuid, what text) returns public.games
language plpgsql security definer set search_path = '' as $$
declare
  found_game public.games;
begin
  select * into found_game from public.games g where g.id = game and g.user_id = (select auth.uid()) and g.kind = what and g.finished_at is null for update;
  if not found then
    raise exception 'game_not_found' using errcode = 'P0002';
  end if;
  return found_game;
end;
$$;

create function private.finish_match(game uuid, moves integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  playing public.games := private.open_game(game, 'match');
begin
  -- Nobody can pair every card faster than this.
  if moves < jsonb_array_length(playing.puzzle -> 'cards') / 2 or now() - playing.created_at < interval '5 seconds' then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;
  return private.end_game(game, playing.user_id, true);
end;
$$;

-- Checks one guess. After three wrong tries the word is shown. Three words out of five win.
create function private.guess_word(game uuid, item integer, guess text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  playing public.games := private.open_game(game, 'guess');
  words jsonb := (select k.key from private.game_keys k where k.game_id = game);
  word text := words ->> item;
  state jsonb := coalesce(playing.progress -> item::text, '{"misses": 0, "done": false}');
  hit boolean;
  all_states jsonb;
begin
  if word is null or item < 0 or (state ->> 'done')::boolean then
    raise exception 'word_not_found' using errcode = 'P0002';
  end if;
  hit := lower(normalize(btrim(guess), nfc)) = word;
  state := jsonb_build_object('hit', hit, 'misses', (state ->> 'misses')::integer + case when hit then 0 else 1 end);
  state := state || jsonb_build_object('done', hit or (state ->> 'misses')::integer >= 3);
  if (state ->> 'done')::boolean then state := state || jsonb_build_object('word', word); end if;
  all_states := playing.progress || jsonb_build_object(item::text, state);
  update public.games g set progress = all_states where g.id = game;
  if (select count(*) from jsonb_each(all_states) s where (s.value ->> 'done')::boolean) = jsonb_array_length(words) then
    return state || jsonb_build_object('end', private.end_game(game, playing.user_id,
      (select count(*) from jsonb_each(all_states) s where (s.value ->> 'hit')::boolean) * 5 >= jsonb_array_length(words) * 3));
  end if;
  return state;
end;
$$;

-- Every step must be a real word that changes exactly one letter.
create function private.finish_ladder(game uuid, steps text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  playing public.games := private.open_game(game, 'ladder');
begin
  if cardinality(steps) not between 2 and 40
    or steps[1] is distinct from playing.puzzle ->> 'start' or steps[cardinality(steps)] is distinct from playing.puzzle ->> 'target'
    or exists (select 1 from unnest(steps) s where not exists (select 1 from private.ladder_words w where w.word = s))
    or exists (
      select 1 from generate_series(2, cardinality(steps)) n
      where (select count(*) from generate_series(1, 4) c where substr(steps[n], c, 1) <> substr(steps[n - 1], c, 1)) <> 1
    ) then
    raise exception 'broken_ladder' using errcode = 'P0001';
  end if;
  return private.end_game(game, playing.user_id, true);
end;
$$;

revoke execute on function private.create_game(text, jsonb, jsonb, uuid, integer, text), private.end_game(uuid, uuid, boolean), private.open_game(uuid, text),
  private.finish_match(uuid, integer), private.guess_word(uuid, integer, text), private.finish_ladder(uuid, text[]) from public;
grant execute on function private.create_game(text, jsonb, jsonb, uuid, integer, text), private.finish_match(uuid, integer), private.guess_word(uuid, integer, text),
  private.finish_ladder(uuid, text[]) to authenticated;

create function public.create_game(what text, puzzle jsonb, key jsonb default null, book uuid default null, chapter integer default null, lang text default null) returns uuid
language sql security invoker set search_path = '' as $$ select private.create_game(what, puzzle, key, book, chapter, lang); $$;
create function public.finish_match(game uuid, moves integer) returns jsonb
language sql security invoker set search_path = '' as $$ select private.finish_match(game, moves); $$;
create function public.guess_word(game uuid, item integer, guess text) returns jsonb
language sql security invoker set search_path = '' as $$ select private.guess_word(game, item, guess); $$;
create function public.finish_ladder(game uuid, steps text[]) returns jsonb
language sql security invoker set search_path = '' as $$ select private.finish_ladder(game, steps); $$;
revoke execute on function public.create_game(text, jsonb, jsonb, uuid, integer, text), public.finish_match(uuid, integer), public.guess_word(uuid, integer, text), public.finish_ladder(uuid, text[]) from public, anon;
grant execute on function public.create_game(text, jsonb, jsonb, uuid, integer, text), public.finish_match(uuid, integer), public.guess_word(uuid, integer, text), public.finish_ladder(uuid, text[]) to authenticated;
